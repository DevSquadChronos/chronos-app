/**
 * Google sign-in hand-off: system browser + `dtt-app://auth/callback` custom
 * protocol deep link (never an embedded webview — FR-013). A random `state`
 * is generated per pending flow and kept only in main-process memory; a
 * callback whose `state` doesn't match is ignored, never allowed to complete
 * a sign-in (security review finding #2 — anti-hijack check).
 */

import { app, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { resolve as resolvePath } from 'node:path';

const CALLBACK_PROTOCOL = 'dtt-app';
const CALLBACK_HOST = 'auth';
const FLOW_TIMEOUT_MS = 5 * 60 * 1000;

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
        // Unknown/forged state — not a flow we started. Ignore silently.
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

    if (parsed.protocol !== `${CALLBACK_PROTOCOL}:`) {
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

/**
 * Registers the `dtt-app://` protocol and the macOS `open-url` listener.
 * Safe to call more than once — only registers a single listener. Should be
 * called once during app startup (main.ts), not lazily on first sign-in, so
 * a cold launch via the deep link is also caught.
 */
export function registerGoogleCallbackProtocol(): void {
    if (protocolRegistered) return;
    protocolRegistered = true;

    if (!app.isDefaultProtocolClient(CALLBACK_PROTOCOL)) {
        // Running unpackaged (`electron .`) reuses the generic Electron binary
        // as the OS-registered handler — without passing execPath + this
        // script's resolved path, the OS has no way to know which app.on('open-url')
        // to deliver the callback to, so the deep link silently goes nowhere.
        if (process.defaultApp && process.argv.length >= 2) {
            app.setAsDefaultProtocolClient(CALLBACK_PROTOCOL, process.execPath, [
                resolvePath(process.argv[1])
            ]);
        } else {
            app.setAsDefaultProtocolClient(CALLBACK_PROTOCOL);
        }
    }

    // macOS hands the URL via this event, including for an already-running app.
    app.on('open-url', (event, url) => {
        event.preventDefault();
        handleCallbackUrl(url);
    });
}

/**
 * Windows/Linux deliver the deep link as argv to a second app instance;
 * main.ts's `second-instance` handler forwards argv here.
 */
export function handleSecondInstanceArgv(argv: string[]): void {
    const url = argv.find((arg) => arg.startsWith(`${CALLBACK_PROTOCOL}://`));
    if (url) {
        handleCallbackUrl(url);
    }
}

/**
 * Starts one Google sign-in flow: opens the system browser to dtt-admin's
 * consent redirect with a fresh `state`, and resolves once the matching
 * `dtt-app://auth/callback` arrives (or the flow times out, treated as
 * cancellation).
 */
export async function startGoogleSignInFlow(baseUrl: string): Promise<GoogleCallbackResult> {
    registerGoogleCallbackProtocol();

    const state = generateState();

    const resultPromise = new Promise<GoogleCallbackResult>((resolve) => {
        const timeoutHandle = setTimeout(() => {
            pendingFlows.delete(state);
            resolve({ error: 'cancelled' });
        }, FLOW_TIMEOUT_MS);

        pendingFlows.set(state, { resolve, timeoutHandle });
    });

    const consentUrl = `${baseUrl}/api/auth/google/redirect?state=${encodeURIComponent(state)}`;
    await shell.openExternal(consentUrl);

    return resultPromise;
}

// Referenced for documentation of the expected callback shape; the desktop
// app never constructs this URL itself, only parses it.
export const CALLBACK_URL_EXAMPLE = `${CALLBACK_PROTOCOL}://${CALLBACK_HOST}/callback?code=...&state=...`;
