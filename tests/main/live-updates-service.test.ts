import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SESSION = { token: 'secret-token', userId: '7', email: 'a@b.c' };

const readSession = vi.fn();
const clearSession = vi.fn();
const isOnline = vi.fn();
const apiPost = vi.fn();
const getCACertificates = vi.fn();
const setDefaultCACertificates = vi.fn();

type StateListener = (change: { previous: string; current: string }) => void;
type AuthHandler = (
    params: { socketId: string; channelName: string },
    callback: (error: Error | null, data: { auth: string } | null) => void
) => void;

class FakePusher {
    static instances: FakePusher[] = [];
    static throwOnConstruct = false;

    key: string;
    options: {
        wsHost?: string;
        wsPort?: number;
        forceTLS?: boolean;
        unavailableTimeout?: number;
        channelAuthorization?: { customHandler: AuthHandler };
    };
    connect = vi.fn();
    disconnect = vi.fn();
    listeners: StateListener[] = [];
    connection = {
        bind: (event: string, listener: StateListener) => {
            if (event === 'state_change') {
                this.listeners.push(listener);
            }
        }
    };

    constructor(key: string, options: FakePusher['options']) {
        if (FakePusher.throwOnConstruct) {
            throw new Error('pusher construct failed');
        }

        this.key = key;
        this.options = options;
        FakePusher.instances.push(this);
    }

    emitState(previous: string, current: string): void {
        for (const listener of this.listeners) {
            listener({ previous, current });
        }
    }
}

class FakeEcho {
    static instances: FakeEcho[] = [];
    static throwOnConstruct = false;
    static throwOnPrivate = false;
    static throwOnDisconnect = false;

    config: { broadcaster: string; client: FakePusher; key: string };
    channels: string[] = [];
    listeners: Record<string, (payload: unknown) => void> = {};
    subscribedCallbacks: Array<() => void> = [];
    disconnect = vi.fn(() => {
        if (FakeEcho.throwOnDisconnect) {
            throw new Error('disconnect failed');
        }
    });

    constructor(config: FakeEcho['config']) {
        if (FakeEcho.throwOnConstruct) {
            throw new Error('echo construct failed');
        }

        this.config = config;
        FakeEcho.instances.push(this);
    }

    private(name: string) {
        if (FakeEcho.throwOnPrivate) {
            throw new Error('subscribe failed');
        }

        this.channels.push(name);

        const channel = {
            listen: (event: string, callback: (payload: unknown) => void) => {
                this.listeners[event] = callback;

                return channel;
            },
            subscribed: (callback: () => void) => {
                this.subscribedCallbacks.push(callback);

                return channel;
            }
        };

        return channel;
    }
}

vi.mock('node:tls', () => ({
    getCACertificates: (...args: unknown[]) => getCACertificates(...args),
    setDefaultCACertificates: (...args: unknown[]) => setDefaultCACertificates(...args)
}));

vi.mock('pusher-js', () => ({ default: FakePusher }));
vi.mock('laravel-echo', () => ({ default: FakeEcho }));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    isOnline: (...args: unknown[]) => isOnline(...args)
}));

vi.mock('@/main/services/api', () => ({
    api: { post: (...args: unknown[]) => apiPost(...args) }
}));

const onChanged = vi.fn();
const onAlertNotification = vi.fn();
const onSessionInvalid = vi.fn();
const onTimerCommand = vi.fn();
const onSubscribed = vi.fn();

async function loadService() {
    vi.resetModules();
    const service = await import('@/main/services/live-updates');
    service.configureLiveUpdates({
        onChanged,
        onAlertNotification,
        onSessionInvalid,
        onTimerCommand,
        onSubscribed
    });

    return service;
}

function pusher(): FakePusher {
    return FakePusher.instances.at(-1) as FakePusher;
}

function echo(): FakeEcho {
    return FakeEcho.instances.at(-1) as FakeEcho;
}

function deliver(payload: unknown): void {
    echo().listeners['.time-entry.changed'](payload);
}

function deliverAlert(payload: unknown): void {
    echo().listeners['.alert.notification'](payload);
}

function authorize(channelName = 'private-users.7') {
    const callback = vi.fn();
    pusher().options.channelAuthorization?.customHandler(
        { socketId: '1.2', channelName },
        callback
    );

    return callback;
}

function subscribeNow(): void {
    for (const callback of echo().subscribedCallbacks) {
        callback();
    }
}

async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
    }
}

beforeEach(() => {
    FakePusher.instances = [];
    FakePusher.throwOnConstruct = false;
    FakeEcho.instances = [];
    FakeEcho.throwOnConstruct = false;
    FakeEcho.throwOnPrivate = false;
    FakeEcho.throwOnDisconnect = false;

    for (const mock of [
        readSession,
        clearSession,
        isOnline,
        apiPost,
        onChanged,
        onAlertNotification,
        onSessionInvalid,
        onTimerCommand,
        onSubscribed,
        getCACertificates,
        setDefaultCACertificates
    ]) {
        mock.mockReset();
    }

    getCACertificates.mockImplementation((type: string) => [`${type}-cert`]);
    readSession.mockReturnValue(SESSION);
    isOnline.mockReturnValue(true);
    apiPost.mockResolvedValue({ kind: 'success', data: { auth: 'key:signature' } });
    process.env.REVERB_APP_KEY = 'app-key';
    process.env.REVERB_HOST = 'reverb.example.test';
    process.env.REVERB_PORT = '8080';
    process.env.REVERB_SCHEME = 'https';
});

afterEach(() => {
    delete process.env.REVERB_APP_KEY;
    delete process.env.REVERB_HOST;
    delete process.env.REVERB_PORT;
    delete process.env.REVERB_SCHEME;
});

describe('live updates service: admin edits reach the app (US1)', () => {
    it('subscribes only to the member private channel and listens for the custom event', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(1);
        expect(FakeEcho.instances).toHaveLength(1);
        expect(echo().config.broadcaster).toBe('reverb');
        expect(echo().config.client).toBe(pusher());
        expect(echo().channels).toEqual(['users.7']);
        expect(Object.keys(echo().listeners)).toEqual([
            '.time-entry.changed',
            '.alert.notification',
            '.timer.command'
        ]);
    });

    it('validates alert notifications and forwards only well-formed ones (DTT-214)', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        deliverAlert({
            id: 'alert-1',
            kind: 'hours_on_task',
            title: 'Hourly check-in',
            body: 'You have added 2h.',
            organizationSlug: 'acme',
            taskId: 7
        });

        expect(onAlertNotification).toHaveBeenCalledTimes(1);
        expect(onAlertNotification).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'alert-1', kind: 'hours_on_task', taskId: 7 })
        );

        deliverAlert({ kind: 'nope' });

        expect(onAlertNotification).toHaveBeenCalledTimes(1);
    });

    it('forwards well-formed timer commands and ignores the rest (DTT-319)', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        const deliverCommand = echo().listeners['.timer.command'];

        deliverCommand({
            id: 12,
            action: 'start',
            taskId: 42,
            organization: 'acme',
            expiresAt: '2026-12-01T19:40:10Z'
        });

        expect(onTimerCommand).toHaveBeenCalledWith({
            id: 12,
            action: 'start',
            taskId: 42,
            organizationSlug: 'acme',
            expiresAt: Date.parse('2026-12-01T19:40:10Z')
        });

        for (const bad of [
            {
                id: 13,
                action: 'stop',
                taskId: null,
                organization: 'acme',
                expiresAt: '2026-12-01T19:40:10Z'
            },
            {
                id: 14,
                action: 'start',
                taskId: null,
                organization: 'acme',
                expiresAt: '2026-12-01T19:40:10Z'
            },
            {
                id: 15,
                action: 'pause',
                taskId: 3,
                organization: 'acme',
                expiresAt: '2026-12-01T19:40:10Z'
            },
            {
                id: 16,
                action: 'pause',
                taskId: null,
                organization: 'Acme!',
                expiresAt: '2026-12-01T19:40:10Z'
            },
            { id: 17, action: 'pause', taskId: null, organization: 'acme', expiresAt: 'soon' }
        ]) {
            deliverCommand(bad);
        }

        expect(onTimerCommand).toHaveBeenCalledTimes(1);

        deliverCommand({
            id: 18,
            action: 'pause',
            taskId: null,
            organization: 'acme',
            expiresAt: '2026-12-01T19:40:10Z',
            addedLater: 'a field the server may add one day'
        });

        expect(onTimerCommand).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: 18, action: 'pause' })
        );
    });

    it('ignores timer commands that arrive on a connection that was stopped', async () => {
        const { reconcileLiveConnection, stopLiveConnection } = await loadService();

        reconcileLiveConnection();

        const deliverCommand = echo().listeners['.timer.command'];

        stopLiveConnection();
        deliverCommand({
            id: 12,
            action: 'pause',
            taskId: null,
            organization: 'acme',
            expiresAt: '2026-12-01T19:40:10Z'
        });

        expect(onTimerCommand).not.toHaveBeenCalled();
    });

    it('tells the app every time the channel is subscribed so it can fetch missed commands', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();
        subscribeNow();
        subscribeNow();

        expect(onSubscribed).toHaveBeenCalledTimes(2);
    });

    it('builds the client from the per-environment config with the public key only', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        expect(pusher().key).toBe('app-key');
        expect(pusher().options).toMatchObject({
            wsHost: 'reverb.example.test',
            wsPort: 8080,
            forceTLS: true,
            unavailableTimeout: 5_000
        });
    });

    it('does nothing when the broadcast settings are not configured', async () => {
        process.env.REVERB_APP_KEY = '';
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(0);
        expect(FakeEcho.instances).toHaveLength(0);
    });

    it('authorizes the channel with the session bearer token', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        const callback = authorize();
        await settle();

        expect(apiPost).toHaveBeenCalledWith('/api/broadcasting/auth', {
            token: 'secret-token',
            body: { socket_id: '1.2', channel_name: 'private-users.7' }
        });
        expect(callback).toHaveBeenCalledWith(null, { auth: 'key:signature' });
    });

    it('refreshes exactly once for a valid message', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'updated', organization: 'acme' });

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledWith('acme');
    });

    it.each(['created', 'updated', 'deleted'])('accepts the %s action', async (action) => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action, organization: 'atlas-labs' });

        expect(onChanged).toHaveBeenCalledWith('atlas-labs');
    });

    it('still handles a valid message that carries extra keys', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'created', organization: 'acme', extra: { nested: true } });

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledWith('acme');
    });

    it('is idempotent while already connected for the same member', async () => {
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();
        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(1);
    });
});

describe('live updates service: connection follows sign-in and connectivity (US2)', () => {
    it('opens nothing while signed out', async () => {
        readSession.mockReturnValue(null);
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(0);
    });

    it('closes the connection on stop and ignores messages that arrive afterwards', async () => {
        const { reconcileLiveConnection, stopLiveConnection } = await loadService();
        reconcileLiveConnection();
        const closing = echo();

        stopLiveConnection();
        closing.listeners['.time-entry.changed']({ action: 'updated', organization: 'acme' });

        expect(closing.disconnect).toHaveBeenCalledTimes(1);
        expect(onChanged).not.toHaveBeenCalled();
    });

    it('closes the connection when the session is gone', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();
        const closing = echo();

        readSession.mockReturnValue(null);
        reconcileLiveConnection();

        expect(closing.disconnect).toHaveBeenCalledTimes(1);
    });

    it('makes no attempt while offline and connects once connectivity returns', async () => {
        isOnline.mockReturnValue(false);
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();
        expect(FakePusher.instances).toHaveLength(0);

        isOnline.mockReturnValue(true);
        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(1);
    });

    it('keeps an open connection when connectivity drops', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        isOnline.mockReturnValue(false);
        reconcileLiveConnection();

        expect(echo().disconnect).not.toHaveBeenCalled();
    });

    it('moves to the new member when the signed-in member changes', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();
        const previous = echo();

        readSession.mockReturnValue({ ...SESSION, userId: '9' });
        reconcileLiveConnection();

        expect(previous.disconnect).toHaveBeenCalledTimes(1);
        expect(echo().channels).toEqual(['users.9']);
    });

    it('treats a 401 from channel authorization as an invalid session and never retries', async () => {
        vi.useFakeTimers();

        try {
            apiPost.mockResolvedValue({ kind: 'http-error', status: 401 });
            const { reconcileLiveConnection } = await loadService();
            reconcileLiveConnection();
            const closing = echo();

            const callback = authorize();
            await settle();
            await vi.advanceTimersByTimeAsync(10 * 60_000);

            expect(callback).toHaveBeenCalledWith(expect.any(Error), null);
            expect(onSessionInvalid).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);
            expect(closing.disconnect).toHaveBeenCalledTimes(1);
            expect(apiPost).toHaveBeenCalledTimes(1);
            expect(FakePusher.instances).toHaveLength(1);
            expect(pusher().connect).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('stops without retrying when the session disappears before authorization', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();
        const closing = echo();

        readSession.mockReturnValue(null);
        const callback = authorize();
        await settle();

        expect(callback).toHaveBeenCalledWith(expect.any(Error), null);
        expect(apiPost).not.toHaveBeenCalled();
        expect(closing.disconnect).toHaveBeenCalledTimes(1);
        expect(onSessionInvalid).not.toHaveBeenCalled();
    });
});

describe('live updates service: tracking never depends on the connection (US4)', () => {
    let unhandled: unknown[];
    const record = (reason: unknown) => unhandled.push(reason);

    beforeEach(() => {
        unhandled = [];
        process.on('unhandledRejection', record);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        process.off('unhandledRejection', record);
        vi.restoreAllMocks();
    });

    it.each([
        ['the Pusher client cannot be built', () => (FakePusher.throwOnConstruct = true)],
        ['Echo cannot be built', () => (FakeEcho.throwOnConstruct = true)],
        ['the channel cannot be subscribed', () => (FakeEcho.throwOnPrivate = true)],
        [
            'the session cannot be read',
            () =>
                readSession.mockImplementation(() => {
                    throw new Error('keychain locked');
                })
        ],
        [
            'connectivity cannot be read',
            () =>
                isOnline.mockImplementation(() => {
                    throw new Error('probe failed');
                })
        ]
    ])('never throws out of reconcile when %s', async (_name, breakIt) => {
        const { reconcileLiveConnection } = await loadService();
        breakIt();

        expect(() => reconcileLiveConnection()).not.toThrow();
    });

    it('never throws out of stop when closing the socket fails', async () => {
        const { reconcileLiveConnection, stopLiveConnection } = await loadService();
        reconcileLiveConnection();
        FakeEcho.throwOnDisconnect = true;

        expect(() => stopLiveConnection()).not.toThrow();
        expect(() => stopLiveConnection()).not.toThrow();
    });

    it('recovers on the next reconcile after a failed open', async () => {
        const { reconcileLiveConnection } = await loadService();
        FakeEcho.throwOnPrivate = true;
        reconcileLiveConnection();

        FakeEcho.throwOnPrivate = false;
        reconcileLiveConnection();

        expect(echo().channels).toEqual(['users.7']);
    });

    it('keeps delivering messages when the refresh callback throws', async () => {
        onChanged.mockImplementation(() => {
            throw new Error('window gone');
        });
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        expect(() => deliver({ action: 'updated', organization: 'acme' })).not.toThrow();
        expect(onChanged).toHaveBeenCalledTimes(1);
    });

    it('always answers the library when the authorization request rejects', async () => {
        apiPost.mockRejectedValue(new Error('socket hang up'));
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        const callback = authorize();
        await settle();

        expect(callback).toHaveBeenCalledWith(expect.any(Error), null);
        expect(unhandled).toEqual([]);
    });

    it('does not reject when invalidating the session throws', async () => {
        apiPost.mockResolvedValue({ kind: 'http-error', status: 401 });
        onSessionInvalid.mockImplementation(() => {
            throw new Error('window gone');
        });
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        const callback = authorize();
        await settle();

        expect(callback).toHaveBeenCalledTimes(1);
        expect(unhandled).toEqual([]);
    });

    it('works without handlers being configured', async () => {
        vi.resetModules();
        const service = await import('@/main/services/live-updates');

        expect(() => service.reconcileLiveConnection()).not.toThrow();
        expect(() => deliver({ action: 'updated', organization: 'acme' })).not.toThrow();
    });
});

describe('live updates service: recovery after a dropped connection (US3)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    async function connected() {
        const service = await loadService();
        service.reconcileLiveConnection();
        pusher().emitState('initialized', 'connecting');
        pusher().emitState('connecting', 'connected');
        subscribeNow();

        return service;
    }

    it('does not refresh on the first connection', async () => {
        await connected();

        expect(onChanged).not.toHaveBeenCalled();
    });

    it('refreshes exactly once after a reconnect', async () => {
        await connected();

        pusher().emitState('connected', 'connecting');
        pusher().emitState('connecting', 'unavailable');
        await vi.advanceTimersByTimeAsync(1_000);
        pusher().emitState('unavailable', 'connecting');
        pusher().emitState('connecting', 'connected');
        subscribeNow();
        subscribeNow();

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledWith(null);
    });

    it('refreshes after every reconnect, once each', async () => {
        await connected();

        for (let drop = 1; drop <= 2; drop++) {
            pusher().emitState('connected', 'connecting');
            pusher().emitState('connecting', 'unavailable');
            await vi.advanceTimersByTimeAsync(30_000);
            pusher().emitState('connecting', 'connected');
            subscribeNow();

            expect(onChanged).toHaveBeenCalledTimes(drop);
        }
    });

    it('refreshes once on the first connection after a start that waited for connectivity', async () => {
        isOnline.mockReturnValue(false);
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        isOnline.mockReturnValue(true);
        reconcileLiveConnection();
        pusher().emitState('connecting', 'connected');
        subscribeNow();
        subscribeNow();

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledWith(null);
    });

    it('retries with increasing delays that stop growing at 30 seconds', async () => {
        await loadService().then(({ reconcileLiveConnection }) => reconcileLiveConnection());

        for (const delay of [1_000, 2_000, 5_000, 10_000, 30_000, 30_000]) {
            const attempts = pusher().connect.mock.calls.length;

            pusher().emitState('connecting', 'unavailable');
            expect(pusher().disconnect).toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(delay - 1);
            expect(pusher().connect.mock.calls).toHaveLength(attempts);

            await vi.advanceTimersByTimeAsync(1);
            expect(pusher().connect.mock.calls).toHaveLength(attempts + 1);
        }
    });

    it('also retries when the library gives up with a failed state', async () => {
        await loadService().then(({ reconcileLiveConnection }) => reconcileLiveConnection());

        pusher().emitState('connecting', 'failed');
        await vi.advanceTimersByTimeAsync(1_000);

        expect(pusher().connect).toHaveBeenCalledTimes(1);
    });

    it('does not stack retries when the library reports the same loss twice', async () => {
        await loadService().then(({ reconcileLiveConnection }) => reconcileLiveConnection());

        pusher().emitState('connecting', 'unavailable');
        pusher().emitState('unavailable', 'unavailable');
        await vi.advanceTimersByTimeAsync(60_000);

        expect(pusher().connect).toHaveBeenCalledTimes(1);
    });

    it('starts the delays over once the channel is subscribed again', async () => {
        await connected();

        for (let loss = 0; loss < 2; loss++) {
            pusher().emitState('connecting', 'unavailable');
            await vi.advanceTimersByTimeAsync(30_000);
        }

        subscribeNow();
        pusher().emitState('connected', 'unavailable');
        const attempts = pusher().connect.mock.calls.length;

        await vi.advanceTimersByTimeAsync(1_000);

        expect(pusher().connect.mock.calls).toHaveLength(attempts + 1);
    });

    it.each([
        ['throttled', { kind: 'http-error', status: 429 }],
        ['forbidden', { kind: 'http-error', status: 403 }],
        ['unavailable', { kind: 'http-error', status: 503 }],
        ['unreachable', { kind: 'network-error' }],
        ['redirected to the login page (302)', { kind: 'http-error', status: 302 }],
        ['redirected to a page that is not JSON', { kind: 'http-error', status: 200 }],
        ['answered without an auth signature', { kind: 'success', data: {} }],
        ['answered with an empty body', { kind: 'success', data: undefined }]
    ])('backs off and reconnects when channel authorization is %s', async (_name, response) => {
        apiPost.mockResolvedValue(response);
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        for (const delay of [1_000, 2_000]) {
            const attempts = pusher().connect.mock.calls.length;
            const callback = authorize();
            await vi.advanceTimersByTimeAsync(0);

            expect(callback).toHaveBeenCalledWith(expect.any(Error), null);
            expect(pusher().disconnect).toHaveBeenCalled();
            expect(onSessionInvalid).not.toHaveBeenCalled();
            expect(clearSession).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(delay - 1);
            expect(pusher().connect.mock.calls).toHaveLength(attempts);

            await vi.advanceTimersByTimeAsync(1);
            expect(pusher().connect.mock.calls).toHaveLength(attempts + 1);
        }
    });

    it('cancels a pending retry when the connection is stopped', async () => {
        const { reconcileLiveConnection, stopLiveConnection } = await loadService();
        reconcileLiveConnection();
        const stale = pusher();

        stale.emitState('connecting', 'unavailable');
        stopLiveConnection();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(stale.connect).not.toHaveBeenCalled();
    });

    it('ignores library state changes that arrive after the connection was stopped', async () => {
        const { reconcileLiveConnection, stopLiveConnection } = await loadService();
        reconcileLiveConnection();
        const stale = pusher();

        stopLiveConnection();
        stale.emitState('connecting', 'unavailable');
        stale.emitState('connecting', 'connected');
        await vi.advanceTimersByTimeAsync(60_000);

        expect(stale.connect).not.toHaveBeenCalled();
        expect(onChanged).not.toHaveBeenCalled();
    });

    it('does not retry on states that are not a loss', async () => {
        await loadService().then(({ reconcileLiveConnection }) => reconcileLiveConnection());

        pusher().emitState('initialized', 'connecting');
        pusher().emitState('connecting', 'connected');
        await vi.advanceTimersByTimeAsync(60_000);

        expect(pusher().connect).not.toHaveBeenCalled();
    });

    it('does not retry after a rejected credential, even across a long wait', async () => {
        apiPost.mockResolvedValue({ kind: 'http-error', status: 401 });
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        authorize();
        await vi.advanceTimersByTimeAsync(10 * 60_000);

        expect(pusher().connect).not.toHaveBeenCalled();
        expect(apiPost).toHaveBeenCalledTimes(1);
    });
});

describe('live updates service: bad messages are ignored (US5)', () => {
    beforeEach(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        ['an unknown action', { action: 'archived', organization: 'acme' }],
        ['a missing action', { organization: 'acme' }],
        ['a missing organization', { action: 'updated' }],
        ['an empty organization', { action: 'updated', organization: '' }],
        ['a path-like organization', { action: 'updated', organization: '../acme' }],
        ['an uppercase organization', { action: 'updated', organization: 'Acme' }],
        ['an oversized organization', { action: 'updated', organization: 'a'.repeat(65) }],
        ['a numeric organization', { action: 'updated', organization: 7 }],
        ['a numeric action', { action: 1, organization: 'acme' }],
        ['an empty object', {}],
        ['a string payload', 'time-entry.changed'],
        ['a number payload', 42],
        ['a null payload', null],
        ['an undefined payload', undefined],
        ['an array payload', [{ action: 'updated', organization: 'acme' }]]
    ])('ignores %s without throwing or refreshing', async (_name, payload) => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        expect(() => deliver(payload)).not.toThrow();
        expect(onChanged).not.toHaveBeenCalled();
        expect(onSessionInvalid).not.toHaveBeenCalled();
    });

    it('logs one warning that does not contain the payload', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'archived', organization: 'secret-org-name' });

        expect(console.warn).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('secret-org-name');
    });

    it('keeps handling good messages after a bad one', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'archived', organization: 'acme' });
        deliver({ action: 'deleted', organization: 'acme' });

        expect(onChanged).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledWith('acme');
    });
});

describe('live updates service: secrets stay out of the logs (FR-012)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('never logs the token, the auth signature or message contents', async () => {
        vi.useFakeTimers();
        const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
            vi.spyOn(console, level).mockImplementation(() => {})
        );
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        authorize();
        await settle();
        deliver({ action: 'archived', organization: 'secret-org-name' });

        apiPost.mockRejectedValue(new Error('socket hang up'));
        authorize();
        await settle();

        apiPost.mockResolvedValue({ kind: 'http-error', status: 429 });
        authorize();
        await settle();
        pusher().emitState('connecting', 'unavailable');
        await vi.advanceTimersByTimeAsync(60_000);

        apiPost.mockResolvedValue({ kind: 'http-error', status: 401 });
        authorize();
        await settle();

        const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));

        expect(logged).not.toContain('secret-token');
        expect(logged).not.toContain('key:signature');
        expect(logged).not.toContain('secret-org-name');
    });
});

describe('live updates service: cleartext broadcast in production', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('warns once when a production build is configured with http', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        process.env.REVERB_SCHEME = 'http';
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();
        reconcileLiveConnection();

        expect(warn).toHaveBeenCalledTimes(1);
        expect(pusher().options.forceTLS).toBe(false);
    });

    it('stays quiet for https and for development builds', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        process.env.REVERB_SCHEME = 'http';
        vi.stubEnv('NODE_ENV', 'development');
        reconcileLiveConnection();

        expect(warn).not.toHaveBeenCalled();
    });
});

describe('live updates service: received events are not logged', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('does not log a valid event', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'updated', organization: 'acme', extra: 'ignored' });
        deliver({ action: 'deleted', organization: 'atlas-labs' });

        expect(log).not.toHaveBeenCalled();
    });

    it('does not log an event it ignores as malformed', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        deliver({ action: 'archived', organization: 'acme' });

        expect(log).not.toHaveBeenCalled();
    });
});

describe('live updates service: trusting the system certificate store for wss', () => {
    it('adds the system certificates to the default ones once, before the first secure connection', async () => {
        const { reconcileLiveConnection } = await loadService();
        reconcileLiveConnection();

        readSession.mockReturnValue({ ...SESSION, userId: '9' });
        reconcileLiveConnection();

        expect(FakePusher.instances).toHaveLength(2);
        expect(setDefaultCACertificates).toHaveBeenCalledTimes(1);
        expect(setDefaultCACertificates).toHaveBeenCalledWith(['default-cert', 'system-cert']);
    });

    it('leaves the certificate store alone for an http connection', async () => {
        process.env.REVERB_SCHEME = 'http';
        const { reconcileLiveConnection } = await loadService();

        reconcileLiveConnection();

        expect(setDefaultCACertificates).not.toHaveBeenCalled();
    });

    it('still connects when the certificate store cannot be extended', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        setDefaultCACertificates.mockImplementation(() => {
            throw new Error('unsupported');
        });
        const { reconcileLiveConnection } = await loadService();

        expect(() => reconcileLiveConnection()).not.toThrow();
        expect(FakePusher.instances).toHaveLength(1);
        vi.restoreAllMocks();
    });
});
