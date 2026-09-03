import type { BrowserWindow, IpcMain } from 'electron';
import {
    apiBaseUrl,
    exchangeGoogleCode,
    revokeSession,
    signInWithPassword,
    toSessionSummary,
    validateSession
} from '../services/auth';
import { clearSession, readSession, writeSession } from '../services/storage';
import { startGoogleSignInFlow } from '../services/google-oauth';
import type { SessionSummary } from '../types/models';
import type { AuthError, AuthErrorCode } from '../constants/auth-error';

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
        const raw = (payload ?? {}) as { force?: unknown };
        void (typeof raw.force === 'boolean' ? raw.force : undefined);

        const existing = readSession();
        clearSession();

        if (existing) {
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

        const summary = toSessionSummary(stored);
        const member = validation.ok ? validation.value : null;

        return {
            signedIn: true,
            email: member?.email ?? summary.email,
            name: member?.name ?? summary.name,
            avatar: member?.avatar ?? summary.avatar,
            signInMethod: summary.signInMethod
        };
    });
}

function emitSessionInvalidated(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('auth:on-session-invalidated', { reason: 'session_expired' });
}

export async function revalidateSessionOnResume(win: BrowserWindow | null): Promise<void> {
    const stored = readSession();
    if (!stored) return;

    const validation = await validateSession(stored.token);
    if (!validation.ok && validation.error.code === 'session_expired') {
        clearSession();
        emitSessionInvalidated(win);
    }
}
