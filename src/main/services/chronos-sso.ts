import { createHash, randomBytes } from 'node:crypto';
import { resolve as resolvePath } from 'node:path';
import { app, shell } from 'electron';
import { apiBaseUrl } from './api';

const CALLBACK_PROTOCOL = 'chronos-app';
const CALLBACK_HOST = 'auth';
const CALLBACK_PATH = '/callback';
const CALLBACK_URI = `${CALLBACK_PROTOCOL}://${CALLBACK_HOST}${CALLBACK_PATH}`;
const AUTHORIZE_PATH = '/auth/desktop/authorize';
const ATTEMPT_TIMEOUT_MS = 5 * 60 * 1000;

export type SignInCallbackResult =
    | { kind: 'code'; code: string; codeVerifier: string }
    | { kind: 'cancelled' }
    | { kind: 'failed' }
    | { kind: 'open-failed' };

interface SignInAttempt {
    state: string;
    codeVerifier: string;
    resolve: (result: SignInCallbackResult) => void;
    timeoutHandle: ReturnType<typeof setTimeout>;
}

let pending: SignInAttempt | null = null;
let protocolRegistered = false;

function randomToken(): string {
    return randomBytes(32).toString('base64url');
}

export function challengeFor(codeVerifier: string): string {
    return createHash('sha256').update(codeVerifier).digest('base64url');
}

function settle(result: SignInCallbackResult): void {
    const attempt = pending;

    if (!attempt) {
        return;
    }

    pending = null;
    clearTimeout(attempt.timeoutHandle);
    attempt.resolve(result);
}

function authorizeUrl(state: string, codeChallenge: string): string | null {
    let base: URL;
    let url: URL;

    try {
        base = new URL(apiBaseUrl());
        url = new URL(`${apiBaseUrl()}${AUTHORIZE_PATH}`);
    } catch {
        return null;
    }

    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== base.origin) {
        return null;
    }

    url.search = new URLSearchParams({
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        redirect_uri: CALLBACK_URI
    }).toString();

    return url.toString();
}

export function handleCallbackUrl(rawUrl: string): void {
    let parsed: URL;

    try {
        parsed = new URL(rawUrl);
    } catch {
        return;
    }

    if (
        parsed.protocol !== `${CALLBACK_PROTOCOL}:` ||
        parsed.host !== CALLBACK_HOST ||
        parsed.pathname !== CALLBACK_PATH
    ) {
        return;
    }

    const attempt = pending;

    if (!attempt || parsed.searchParams.get('state') !== attempt.state) {
        return;
    }

    const code = parsed.searchParams.get('code');
    settle(code ? { kind: 'code', code, codeVerifier: attempt.codeVerifier } : { kind: 'failed' });
}

export function registerCallbackProtocol(): void {
    if (protocolRegistered) {
        return;
    }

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

export function cancelSignIn(): void {
    settle({ kind: 'cancelled' });
}

export async function startSignIn(): Promise<SignInCallbackResult> {
    registerCallbackProtocol();
    cancelSignIn();

    const state = randomToken();
    const codeVerifier = randomToken();
    const url = authorizeUrl(state, challengeFor(codeVerifier));

    if (!url) {
        console.error('[auth] sign-in aborted: the Chronos URL is not a valid http(s) origin');

        return { kind: 'open-failed' };
    }

    const result = new Promise<SignInCallbackResult>((resolve) => {
        const timeoutHandle = setTimeout(() => settle({ kind: 'cancelled' }), ATTEMPT_TIMEOUT_MS);
        pending = { state, codeVerifier, resolve, timeoutHandle };
    });

    try {
        await shell.openExternal(url);
    } catch {
        console.error('[auth] sign-in aborted: the browser could not be opened');

        if (pending?.state === state) {
            settle({ kind: 'open-failed' });
        }
    }

    return result;
}
