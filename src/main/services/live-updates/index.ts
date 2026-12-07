import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { z } from 'zod';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { BACKOFF_SCHEDULE_MS, UNAVAILABLE_TIMEOUT_MS } from '@/main/constants/live-updates';
import { api } from '@/main/services/api';
import { clearSession, readSession } from '@/main/services/storage';
import { isOnline } from '@/main/services/sync/heartbeat';
import { parseTimerCommand } from '@/main/services/timer-commands/parse';
import type { LiveUpdatesHandlers } from '@/main/types/live-updates';
import { parseAlertNotification } from './alert-notification';

const TIME_ENTRY_CHANGED_EVENT = '.time-entry.changed';
const ALERT_NOTIFICATION_EVENT = '.alert.notification';
const TIMER_COMMAND_EVENT = '.timer.command';
const BROADCAST_AUTH_PATH = '/api/broadcasting/auth';

const messageSchema = z.object({
    action: z.enum(['created', 'updated', 'deleted']),
    organization: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9-]*$/)
});

interface BroadcastConfig {
    key: string;
    host: string;
    port: number;
    forceTLS: boolean;
}

interface Connection {
    echo: Echo<'reverb'>;
    pusher: Pusher;
    userId: string;
    hasSubscribed: boolean;
    needsCatchUp: boolean;
    backoffStep: number;
    retryTimer: ReturnType<typeof setTimeout> | null;
}

type AuthParams = { socketId: string; channelName: string };
type AuthCallback = (error: Error | null, data: { auth: string } | null) => void;

let handlers: LiveUpdatesHandlers | null = null;
let connection: Connection | null = null;
let deferredStart = false;
let warnedInsecure = false;
let trustedSystemCertificates = false;

function readConfig(): BroadcastConfig | null {
    const key = process.env.REVERB_APP_KEY;
    const host = process.env.REVERB_HOST;

    if (!key || !host) {
        return null;
    }

    const forceTLS = process.env.REVERB_SCHEME !== 'http';

    if (!forceTLS && process.env.NODE_ENV === 'production' && !warnedInsecure) {
        warnedInsecure = true;
        console.warn('[live-updates] REVERB_SCHEME is http in a production build');
    }

    return { key, host, port: Number(process.env.REVERB_PORT) || (forceTLS ? 443 : 80), forceTLS };
}

function guard(action: string, run: () => void): void {
    try {
        run();
    } catch (error) {
        console.error(
            '[live-updates]',
            action,
            'failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }
}

type AuthFailure = 'session' | 'unauthorized' | 'failed';
type AuthOutcome = { auth: string } | { failure: AuthFailure };

async function requestAuth(params: AuthParams): Promise<AuthOutcome> {
    const session = readSession();

    if (!session) {
        return { failure: 'session' };
    }

    const result = await api.post<{ auth: string }>(BROADCAST_AUTH_PATH, {
        token: session.token,
        body: { socket_id: params.socketId, channel_name: params.channelName }
    });

    if (result.kind === 'success') {
        const auth = result.data?.auth;

        return typeof auth === 'string' && auth !== '' ? { auth } : { failure: 'failed' };
    }

    const unauthorized =
        result.kind === 'http-error' &&
        result.status === HTTP_STATUS.UNAUTHORIZED &&
        readSession()?.token === session.token;

    return { failure: unauthorized ? 'unauthorized' : 'failed' };
}

function invalidateSession(): void {
    guard('close', stopLiveConnection);
    guard('clear session', clearSession);
    guard('notify session invalid', () => handlers?.onSessionInvalid());
}

async function authorizeChannel(
    params: AuthParams,
    callback: AuthCallback,
    retryLater: () => void
): Promise<void> {
    let outcome: AuthOutcome = { failure: 'failed' };

    try {
        outcome = await requestAuth(params);
    } catch (error) {
        console.error(
            '[live-updates] authorization request failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }

    guard('answer authorization', () =>
        'auth' in outcome
            ? callback(null, { auth: outcome.auth })
            : callback(new Error('channel authorization failed'), null)
    );

    if ('auth' in outcome) {
        return;
    }

    if (outcome.failure === 'session') {
        guard('close', stopLiveConnection);
    }

    if (outcome.failure === 'unauthorized') {
        invalidateSession();
    }

    if (outcome.failure === 'failed') {
        guard('schedule reconnect', retryLater);
    }
}

function scheduleReconnect(active: Connection): void {
    if (active.retryTimer !== null) {
        return;
    }

    guard('close', () => active.pusher.disconnect());

    const delay = BACKOFF_SCHEDULE_MS[Math.min(active.backoffStep, BACKOFF_SCHEDULE_MS.length - 1)];

    active.backoffStep++;
    active.retryTimer = setTimeout(() => {
        active.retryTimer = null;

        if (connection === active) {
            guard('reconnect', () => active.pusher.connect());
        }
    }, delay);
}

function onStateChange(pusher: Pusher, state: string): void {
    const active = connection;

    if (!active || active.pusher !== pusher || state === 'connected' || state === 'initialized') {
        return;
    }

    if (active.hasSubscribed) {
        active.needsCatchUp = true;
    }

    if (state === 'unavailable' || state === 'failed') {
        scheduleReconnect(active);
    }
}

function onSubscribed(echo: Echo<'reverb'>): void {
    const active = connection;

    if (!active || active.echo !== echo) {
        return;
    }

    active.backoffStep = 0;
    active.hasSubscribed = true;

    guard('notify subscribed', () => handlers?.onSubscribed());

    if (active.needsCatchUp) {
        active.needsCatchUp = false;
        guard('notify refresh', () => handlers?.onChanged(null));
    }
}

function trustSystemCertificates(): void {
    if (trustedSystemCertificates) {
        return;
    }

    trustedSystemCertificates = true;

    guard('trust system certificates', () =>
        setDefaultCACertificates([...getCACertificates('default'), ...getCACertificates('system')])
    );
}

function open(config: BroadcastConfig, userId: string, deferred: boolean): void {
    if (config.forceTLS) {
        trustSystemCertificates();
    }

    const pusher = new Pusher(config.key, {
        cluster: '',
        wsHost: config.host,
        wsPort: config.port,
        wssPort: config.port,
        forceTLS: config.forceTLS,
        enabledTransports: ['ws', 'wss'],
        unavailableTimeout: UNAVAILABLE_TIMEOUT_MS,
        channelAuthorization: {
            transport: 'ajax',
            endpoint: BROADCAST_AUTH_PATH,
            customHandler: (params, callback) =>
                void authorizeChannel(params, callback, () => {
                    if (connection?.pusher === pusher) {
                        scheduleReconnect(connection);
                    }
                })
        }
    });

    try {
        const echo = new Echo({ broadcaster: 'reverb', client: pusher, key: config.key });

        pusher.connection.bind('state_change', ({ current }: { current: string }) =>
            guard('state change', () => onStateChange(pusher, current))
        );

        echo.private(`users.${userId}`)
            .listen(TIME_ENTRY_CHANGED_EVENT, (payload: unknown) =>
                guard('handle message', () => {
                    if (connection?.echo === echo) {
                        handleMessage(payload);
                    }
                })
            )
            .listen(ALERT_NOTIFICATION_EVENT, (payload: unknown) =>
                guard('handle alert', () => {
                    if (connection?.echo === echo) {
                        handleAlertNotification(payload);
                    }
                })
            )
            .listen(TIMER_COMMAND_EVENT, (payload: unknown) =>
                guard('handle timer command', () => {
                    if (connection?.echo === echo) {
                        handleTimerCommand(payload);
                    }
                })
            )
            .subscribed(() => guard('subscribed', () => onSubscribed(echo)));

        connection = {
            echo,
            pusher,
            userId,
            hasSubscribed: false,
            needsCatchUp: deferred,
            backoffStep: 0,
            retryTimer: null
        };
    } catch (error) {
        guard('close', () => pusher.disconnect());

        throw error;
    }
}

function handleMessage(payload: unknown): void {
    const message = messageSchema.safeParse(payload);

    if (!message.success) {
        console.warn('[live-updates] ignored malformed message');

        return;
    }

    const { organization } = message.data;

    guard('notify refresh', () => handlers?.onChanged(organization));
}

function handleAlertNotification(payload: unknown): void {
    const parsed = parseAlertNotification(payload);

    if (!parsed) {
        console.warn('[alerts] ignored malformed notification');

        return;
    }

    guard('notify alert', () => handlers?.onAlertNotification(parsed));
}

function handleTimerCommand(payload: unknown): void {
    const command = parseTimerCommand(payload);

    if (!command) {
        console.warn('[timer-commands] ignored malformed command');

        return;
    }

    guard('notify timer command', () => handlers?.onTimerCommand(command));
}

export function configureLiveUpdates(next: LiveUpdatesHandlers): void {
    handlers = next;
}

export function stopLiveConnection(): void {
    const closing = connection;

    connection = null;

    if (!closing) {
        return;
    }

    if (closing.retryTimer !== null) {
        clearTimeout(closing.retryTimer);
    }

    guard('close', () => closing.echo.disconnect());
}

export function reconcileLiveConnection(): void {
    guard('reconcile', () => {
        const config = readConfig();
        const session = readSession();

        if (!config || !session) {
            stopLiveConnection();
            deferredStart = false;

            return;
        }

        if (connection?.userId === session.userId) {
            return;
        }

        stopLiveConnection();

        if (!isOnline()) {
            deferredStart = true;

            return;
        }

        const deferred = deferredStart;

        deferredStart = false;
        open(config, session.userId, deferred);
    });
}
