import { app, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { resolve as resolvePath } from 'node:path';
import { apiBaseUrl } from './api';

const CALLBACK_PROTOCOL = 'dtt-app';
const CALLBACK_HOST = 'auth';
const FLOW_TIMEOUT_MS = 5 * 60 * 1000;

export const GOOGLE_CALLBACK_ERROR = {
    NO_ACCOUNT: 'no_account',
    CANCELLED: 'cancelled'
} as const;

export interface GoogleCallbackResult {
    code?: string;
    error?: string;
}

interface PendingFlow {
    resolve: (result: GoogleCallbackResult) => void;
    timeoutHandle: ReturnType<typeof setTimeout>;
}

const pendingFlows = new Map<string, PendingFlow>();
let protocolRegistered = false;

function generateState(): string {
    return randomBytes(32).toString('hex');
}

function settleFlow(state: string, result: GoogleCallbackResult): void {
    const flow = pendingFlows.get(state);
    if (!flow) {
        return;
    }

    pendingFlows.delete(state);
    clearTimeout(flow.timeoutHandle);
    flow.resolve(result);
}

function handleCallbackUrl(rawUrl: string): void {
    let parsed: URL;

    try {
        parsed = new URL(rawUrl);
    } catch {
        return;
    }

    if (parsed.protocol !== `${CALLBACK_PROTOCOL}:` || parsed.host !== CALLBACK_HOST) {
        return;
    }

    const state = parsed.searchParams.get('state');
    if (!state) {
        return;
    }

    const code = parsed.searchParams.get('code') ?? undefined;
    const error = parsed.searchParams.get('error') ?? undefined;
    settleFlow(state, { code, error });
}

export function registerGoogleCallbackProtocol(): void {
    if (protocolRegistered) return;
    protocolRegistered = true;

    if (!app.isDefaultProtocolClient(CALLBACK_PROTOCOL)) {
        if (process.defaultApp && process.argv.length >= 2) {
            app.setAsDefaultProtocolClient(CALLBACK_PROTOCOL, process.execPath, [
                resolvePath(process.argv[1])
            ]);
        } else {
            app.setAsDefaultProtocolClient(CALLBACK_PROTOCOL);
        }
    }

    app.on('open-url', (event, url) => {
        event.preventDefault();
        handleCallbackUrl(url);
    });
}

export function handleSecondInstanceArgv(argv: string[]): void {
    const url = argv.find((arg) => arg.startsWith(`${CALLBACK_PROTOCOL}://`));
    if (url) {
        handleCallbackUrl(url);
    }
}

export async function startGoogleSignInFlow(): Promise<GoogleCallbackResult> {
    registerGoogleCallbackProtocol();

    const state = generateState();

    const resultPromise = new Promise<GoogleCallbackResult>((resolve) => {
        const timeoutHandle = setTimeout(() => {
            pendingFlows.delete(state);
            resolve({ error: GOOGLE_CALLBACK_ERROR.CANCELLED });
        }, FLOW_TIMEOUT_MS);

        pendingFlows.set(state, { resolve, timeoutHandle });
    });

    const consentUrl = `${apiBaseUrl()}/api/auth/google/redirect?state=${encodeURIComponent(state)}`;
    await shell.openExternal(consentUrl);

    return resultPromise;
}

export const CALLBACK_URL_EXAMPLE = `${CALLBACK_PROTOCOL}://${CALLBACK_HOST}/callback?code=...&state=...`;
