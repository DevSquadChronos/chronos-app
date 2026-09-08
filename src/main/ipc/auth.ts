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
import { GOOGLE_CALLBACK_ERROR, startGoogleSignInFlow } from '../services/google-oauth';
import {
    AUTH_ERROR_CODE,
    type AuthError,
    type AuthErrorCode,
    type GetSessionResult,
    type SignInResult
} from '../../contracts/auth';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SignOutResponse = { ok: true };

function unknownError(): AuthError {
    return { code: AUTH_ERROR_CODE.UNKNOWN_ERROR };
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
}

export function registerAuthHandlers(ipc: IpcMain): void {
    ipc.handle(
        'auth:sign-in-with-password',
        async (_event, payload: unknown): Promise<SignInResult> => {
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

            if (!writeSession(result.value)) {
                return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
            }

            return { ok: true, session: toSessionSummary(result.value) };
        }
    );

    ipc.handle('auth:sign-in-with-google', async (): Promise<SignInResult> => {
        const callback = await startGoogleSignInFlow(apiBaseUrl());

        if (callback.error) {
            const code: AuthErrorCode =
                callback.error === GOOGLE_CALLBACK_ERROR.NO_ACCOUNT
                    ? AUTH_ERROR_CODE.GOOGLE_NO_ACCOUNT
                    : AUTH_ERROR_CODE.GOOGLE_CANCELLED;
            return { ok: false, error: { code } };
        }

        if (!isNonEmptyString(callback.code)) {
            return { ok: false, error: { code: AUTH_ERROR_CODE.GOOGLE_CANCELLED } };
        }

        const result = await exchangeGoogleCode(callback.code);
        if (!result.ok) {
            return { ok: false, error: result.error };
        }

        if (!writeSession(result.value)) {
            return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
        }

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

    ipc.handle('auth:get-session', async (): Promise<GetSessionResult> => {
        const stored = readSession();
        if (!stored) {
            return { signedIn: false, reason: null };
        }

        const validation = await validateSession(stored.token);
        if (!validation.ok && validation.error.code === AUTH_ERROR_CODE.SESSION_EXPIRED) {
            clearSession();
            return { signedIn: false, reason: AUTH_ERROR_CODE.SESSION_EXPIRED };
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
    win.webContents.send('auth:on-session-invalidated', {
        reason: AUTH_ERROR_CODE.SESSION_EXPIRED
    });
}

export async function revalidateSessionOnResume(win: BrowserWindow | null): Promise<void> {
    const stored = readSession();
    if (!stored) return;

    const validation = await validateSession(stored.token);
    if (!validation.ok && validation.error.code === AUTH_ERROR_CODE.SESSION_EXPIRED) {
        clearSession();
        emitSessionInvalidated(win);
    }
}
