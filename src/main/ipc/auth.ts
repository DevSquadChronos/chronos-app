import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import {
    exchangeGoogleCode,
    revokeSession,
    signInWithPassword,
    toSessionSummary,
    validateSession
} from '@/main/services/auth';
import { clearSession, readSession, writeSession } from '@/main/services/storage';
import { abandonTracking, restoreTracking } from '@/main/services/tracking';
import { stopCaptureTimer } from '@/main/services/screenshot';
import { stopIdleWatch } from '@/main/services/idle';
import { GOOGLE_CALLBACK_ERROR, startGoogleSignInFlow } from '@/main/services/google-oauth';
import { resumeAllSync } from '@/main/services/sync/account';
import { emitSessionInvalidated } from './auth-events';
import { emitTrackingStateChanged } from './tracking-events';
import { syncRestoredTracking } from './tracking';
import {
    AUTH_ERROR_CODE,
    type AuthError,
    type AuthErrorCode,
    type GetSessionResult,
    type SignInResult
} from '@/contracts/auth';

const signInWithPasswordSchema = z.object({
    email: z.email(),
    password: z.string().min(1)
});

const googleAuthorizationCodeSchema = z.string().min(1);

type SignOutResponse = { ok: true };

function unknownError(): AuthError {
    return { code: AUTH_ERROR_CODE.UNKNOWN_ERROR };
}

function resumeSyncAfterSignIn(memberId: string, getWindow: () => BrowserWindow | null): void {
    resumeAllSync();
    restoreTracking(memberId);
    syncRestoredTracking(getWindow);
}

export function signOutCurrentSession(getWindow: () => BrowserWindow | null): void {
    const existing = readSession();

    abandonTracking();
    stopCaptureTimer();
    stopIdleWatch();
    clearSession();
    emitTrackingStateChanged(getWindow(), null);

    if (existing) {
        void revokeSession(existing.token);
    }
}

export function registerAuthHandlers(ipc: IpcMain, getWindow: () => BrowserWindow | null): void {
    ipc.handle(
        'auth:sign-in-with-password',
        async (_event, payload: unknown): Promise<SignInResult> => {
            const parsed = signInWithPasswordSchema.safeParse(payload);

            if (!parsed.success) {
                return { ok: false, error: unknownError() };
            }

            const { email, password } = parsed.data;
            const result = await signInWithPassword(email, password);
            if (!result.ok) {
                return { ok: false, error: result.error };
            }

            if (!writeSession(result.value)) {
                return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
            }

            resumeSyncAfterSignIn(result.value.memberId, getWindow);

            return { ok: true, session: toSessionSummary(result.value) };
        }
    );

    ipc.handle('auth:sign-in-with-google', async (): Promise<SignInResult> => {
        const callback = await startGoogleSignInFlow();

        if (callback.error) {
            const code: AuthErrorCode =
                callback.error === GOOGLE_CALLBACK_ERROR.NO_ACCOUNT
                    ? AUTH_ERROR_CODE.GOOGLE_NO_ACCOUNT
                    : AUTH_ERROR_CODE.GOOGLE_CANCELLED;
            return { ok: false, error: { code } };
        }

        const authorizationCode = googleAuthorizationCodeSchema.safeParse(callback.code);

        if (!authorizationCode.success) {
            return { ok: false, error: { code: AUTH_ERROR_CODE.GOOGLE_CANCELLED } };
        }

        const result = await exchangeGoogleCode(authorizationCode.data);
        if (!result.ok) {
            return { ok: false, error: result.error };
        }

        if (!writeSession(result.value)) {
            return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
        }

        resumeSyncAfterSignIn(result.value.memberId, getWindow);

        return { ok: true, session: toSessionSummary(result.value) };
    });

    ipc.handle('auth:sign-out', async (_event, payload: unknown): Promise<SignOutResponse> => {
        const raw = (payload ?? {}) as { force?: unknown };
        void (typeof raw.force === 'boolean' ? raw.force : undefined);

        signOutCurrentSession(getWindow);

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

export async function revalidateSessionOnResume(win: BrowserWindow | null): Promise<void> {
    const stored = readSession();
    if (!stored) return;

    const validation = await validateSession(stored.token);
    if (!validation.ok && validation.error.code === AUTH_ERROR_CODE.SESSION_EXPIRED) {
        clearSession();
        emitSessionInvalidated(win);
    }
}
