/**
 * Registers the `auth:*` IPC surface (contracts/feature-DTT-95/contracts/ipc-auth.md).
 * Every payload from the renderer is validated here before any backend call.
 */

import type { BrowserWindow, IpcMain } from 'electron';
import {
    apiBaseUrl,
    exchangeGoogleCode,
    revokeSession,
    signInWithPassword,
    toSessionSummary,
    validateSession,
    type AuthError,
    type AuthErrorCode,
    type SessionSummary
} from './auth-service';
import { clearSession, readSession, writeSession } from './session-store';
import { startGoogleSignInFlow } from './google-oauth';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SignInResponse = { ok: true; session: SessionSummary } | { ok: false; error: AuthError };

type SignOutResponse = { ok: true };

type GetSessionResponse =
    ({ signedIn: true } & SessionSummary) | { signedIn: false; reason: 'session_expired' | null };

function unknownError(): AuthError {
    return { code: 'unknown_error' };
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
}

/**
 * Registers every `auth:*` handler. The `auth:on-session-invalidated` push
 * channel is not driven from here — main.ts calls `revalidateSessionOnResume`
 * (below) on window focus, since only it holds a live `BrowserWindow`
 * reference (plan.md: "session validity is checked on launch/resume only",
 * no sustained polling).
 */
export function registerAuthHandlers(ipc: IpcMain): void {
    ipc.handle(
        'auth:sign-in-with-password',
        async (_event, payload: unknown): Promise<SignInResponse> => {
            const { email, password } = (payload ?? {}) as { email?: unknown; password?: unknown };

            if (
                !isNonEmptyString(email) ||
                !EMAIL_SHAPE.test(email) ||
                !isNonEmptyString(password)
            ) {
                return { ok: false, error: unknownError() };
            }

            const result = await signInWithPassword(email, password);
            if (!result.ok) {
                return { ok: false, error: result.error };
            }

            writeSession(result.value);
            return { ok: true, session: toSessionSummary(result.value) };
        }
    );

    ipc.handle('auth:sign-in-with-google', async (): Promise<SignInResponse> => {
        const callback = await startGoogleSignInFlow(apiBaseUrl());

        if (callback.error) {
            const code: AuthErrorCode =
                callback.error === 'no_account' ? 'google_no_account' : 'google_cancelled';
            return { ok: false, error: { code } };
        }

        if (!isNonEmptyString(callback.code)) {
            return { ok: false, error: { code: 'google_cancelled' } };
        }

        const result = await exchangeGoogleCode(callback.code);
        if (!result.ok) {
            return { ok: false, error: result.error };
        }

        writeSession(result.value);
        return { ok: true, session: toSessionSummary(result.value) };
    });

    ipc.handle('auth:sign-out', async (_event, payload: unknown): Promise<SignOutResponse> => {
        // `force` is validated for shape only — the confirm-before-sign-out
        // decision (FR-007-FR-009) is entirely a renderer-side concern per
        // contracts/ipc-auth.md; main has no tracking awareness.
        const raw = (payload ?? {}) as { force?: unknown };
        void (typeof raw.force === 'boolean' ? raw.force : undefined);

        const existing = readSession();
        clearSession();

        if (existing) {
            // Best-effort, never blocks the local sign-out on its result.
            void revokeSession(existing.token);
        }

        return { ok: true };
    });

    ipc.handle('auth:get-session', async (): Promise<GetSessionResponse> => {
        const stored = readSession();
        if (!stored) {
            return { signedIn: false, reason: null };
        }

        const validation = await validateSession(stored.token);
        if (!validation.ok && validation.error.code === 'session_expired') {
            clearSession();
            return { signedIn: false, reason: 'session_expired' };
        }

        // A network/unknown error while validating does not sign the member
        // out — only an explicit server-side rejection does (spec Assumptions:
        // "long-lived, silently-renewed", not tied to connectivity blips).
        const summary = toSessionSummary(stored);
        return { email: summary.email, signInMethod: summary.signInMethod, signedIn: true };
    });
}

/** Emits the `auth:on-session-invalidated` push event to the renderer. */
function emitSessionInvalidated(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('auth:on-session-invalidated', { reason: 'session_expired' });
}

/**
 * Re-validates the stored session against dtt-admin and, if it has been
 * explicitly revoked/expired server-side, clears it and notifies the
 * renderer via the push channel (FR-010, spec Edge Cases). Intended to be
 * called on app/window resume, not on a timer.
 */
export async function revalidateSessionOnResume(win: BrowserWindow | null): Promise<void> {
    const stored = readSession();
    if (!stored) return;

    const validation = await validateSession(stored.token);
    if (!validation.ok && validation.error.code === 'session_expired') {
        clearSession();
        emitSessionInvalidated(win);
    }
}
