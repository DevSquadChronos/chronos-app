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
import { abandonTracking, listPendingSessions, restoreTracking } from '@/main/services/tracking';
import {
    discardQueue as discardScreenshotQueue,
    getQueue as getScreenshotQueue,
    retryQueuedUploads,
    stopCaptureTimer
} from '@/main/services/screenshot';
import {
    discardQueue as discardActivityQueue,
    getQueue as getActivityQueue,
    retryQueuedUploads as retryQueuedActivityUploads,
    stopActivityReportTimer
} from '@/main/services/activity-report';
import {
    discardPending as discardControlQueuePending,
    isControlQueuePaused,
    retryPending as retryControlQueuePending
} from '@/main/services/sync/control-queue';
import { isActivityQueuePaused } from '@/main/services/sync/activity-queue';
import { isMediaQueuePaused } from '@/main/services/sync/media-queue';
import { isOnline } from '@/main/services/sync/heartbeat';
import { stopIdleWatch } from '@/main/services/idle';
import { GOOGLE_CALLBACK_ERROR, startGoogleSignInFlow } from '@/main/services/google-oauth';
import { resumeAllSync } from '@/main/services/sync/account';
import {
    reconcileMonitoring,
    setActiveOrganization,
    stopMonitoring
} from '@/main/services/monitoring';
import { forgetKnownOrganizations } from '@/main/services/workspace';
import {
    countPendingEvents as countPendingUsbEvents,
    discardAll as discardUsbQueue,
    flushUsbQueue
} from '@/main/services/usb/queue';
import { isUsbQueuePaused } from '@/main/services/sync/usb-queue';
import {
    countPendingEvents as countPendingGitRemoteEvents,
    discardAll as discardGitRemoteQueue,
    flushGitRemoteQueue
} from '@/main/services/git-remotes/queue';
import { isGitRemoteQueuePaused } from '@/main/services/sync/git-remote-queue';
import { clearMonitoringSettings } from '@/main/services/monitoring-settings';
import { reconcileLiveConnection, stopLiveConnection } from '@/main/services/live-updates';
import { emitSessionInvalidated } from './auth-events';
import { emitTrackingStateChanged } from './tracking-events';
import { syncRestoredTracking } from './tracking';
import {
    AUTH_ERROR_CODE,
    SIGN_OUT_ERROR_CODE,
    type AuthError,
    type AuthErrorCode,
    type GetSessionResult,
    type SignInResult,
    type SignOutResult
} from '@/contracts/auth';

const signInWithPasswordSchema = z.object({
    email: z.email(),
    password: z.string().min(1)
});

const googleAuthorizationCodeSchema = z.string().min(1);

function pendingSyncCount(): number {
    return (
        listPendingSessions().length +
        getScreenshotQueue().length +
        getActivityQueue().length +
        countPendingUsbEvents() +
        countPendingGitRemoteEvents()
    );
}

function isSyncPausedForAccount(): boolean {
    return (
        isControlQueuePaused() ||
        isMediaQueuePaused() ||
        isActivityQueuePaused() ||
        isUsbQueuePaused() ||
        isGitRemoteQueuePaused()
    );
}

function discardAllPendingSync(): void {
    discardControlQueuePending();
    discardScreenshotQueue();
    discardActivityQueue();
    discardUsbQueue();
    discardGitRemoteQueue();
}

function unknownError(): AuthError {
    return { code: AUTH_ERROR_CODE.UNKNOWN_ERROR };
}

function resumeSyncAfterSignIn(userId: string, getWindow: () => BrowserWindow | null): void {
    resumeAllSync();
    restoreTracking(userId);
    syncRestoredTracking(getWindow);
    void reconcileMonitoring();
    reconcileLiveConnection();
}

export function signOutCurrentSession(getWindow: () => BrowserWindow | null): void {
    const existing = readSession();

    stopCaptureTimer();
    stopActivityReportTimer();
    abandonTracking();
    stopIdleWatch();
    stopMonitoring();
    setActiveOrganization(null);
    forgetKnownOrganizations();
    clearMonitoringSettings();
    clearSession();
    emitTrackingStateChanged(getWindow(), null);
    stopLiveConnection();

    if (existing) {
        void revokeSession(existing.token);
    }
}

export async function attemptSignOut(
    getWindow: () => BrowserWindow | null
): Promise<SignOutResult> {
    if (!isOnline()) {
        return {
            ok: false,
            error: { code: SIGN_OUT_ERROR_CODE.OFFLINE, pendingCount: pendingSyncCount() }
        };
    }

    if (pendingSyncCount() > 0) {
        await Promise.all([
            retryControlQueuePending(),
            retryQueuedUploads(),
            retryQueuedActivityUploads(),
            flushUsbQueue(),
            flushGitRemoteQueue()
        ]);
    }

    const remaining = pendingSyncCount();

    if (remaining > 0) {
        if (!isSyncPausedForAccount()) {
            return {
                ok: false,
                error: { code: SIGN_OUT_ERROR_CODE.SYNC_PENDING, pendingCount: remaining }
            };
        }

        console.error(
            '[auth] discarding pending sync data blocked by an account-level error',
            remaining
        );
        discardAllPendingSync();
    }

    signOutCurrentSession(getWindow);

    return { ok: true };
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

            resumeSyncAfterSignIn(result.value.userId, getWindow);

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

        resumeSyncAfterSignIn(result.value.userId, getWindow);

        return { ok: true, session: toSessionSummary(result.value) };
    });

    ipc.handle('auth:sign-out', async (): Promise<SignOutResult> => attemptSignOut(getWindow));

    ipc.handle('auth:get-session', async (): Promise<GetSessionResult> => {
        const stored = readSession();
        if (!stored) {
            return { signedIn: false, reason: null };
        }

        const validation = await validateSession(stored.token);
        if (!validation.ok && validation.error.code === AUTH_ERROR_CODE.SESSION_EXPIRED) {
            clearSession();
            stopLiveConnection();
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
        stopLiveConnection();
    }
}
