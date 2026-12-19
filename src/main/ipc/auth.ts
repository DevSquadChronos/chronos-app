import type { BrowserWindow, IpcMain, IpcMainInvokeEvent } from 'electron';
import { AUTH_ERROR_CODE, SIGN_OUT_ERROR_CODE } from '@/contracts/auth';
import type { AuthError, GetSessionResult, SignInResult, SignOutResult } from '@/contracts/auth';
import { setActiveOrganizationSlug } from '@/main/services/active-organization';
import {
    countQueue as countActivityQueue,
    discardQueue as discardActivityQueue,
    retryQueuedUploads as retryQueuedActivityUploads,
    stopActivityReportTimer
} from '@/main/services/activity-report';
import {
    exchangeAuthorizationCode,
    revokeSession,
    toSessionSummary,
    validateSession
} from '@/main/services/auth';
import { forgetKnownCalendarEvents } from '@/main/services/calendar-events';
import { cancelSignIn, startSignIn } from '@/main/services/chronos-sso';
import { clearEffectiveTimezone } from '@/main/services/effective-timezone';
import {
    countPendingEvents as countPendingGitRemoteEvents,
    discardAll as discardGitRemoteQueue,
    flushGitRemoteQueue
} from '@/main/services/git-remotes/queue';
import {
    applyPersistedIdleEpisode,
    stopIdleWatch,
    takePendingIdleInstant
} from '@/main/services/idle';
import { syncLanguage, syncLanguageIfStale } from '@/main/services/language-sync';
import { reconcileLiveConnection, stopLiveConnection } from '@/main/services/live-updates';
import { reconcileMonitoring, stopMonitoring } from '@/main/services/monitoring';
import { clearMonitoringSettings } from '@/main/services/monitoring-settings';
import {
    countQueue as countScreenshotQueue,
    discardQueue as discardScreenshotQueue,
    retryQueuedUploads,
    stopCaptureTimer
} from '@/main/services/screenshot';
import { clearSession, readSession, writeSession } from '@/main/services/storage';
import {
    countPendingOccurrences as countPendingSuspiciousOccurrences,
    discardAll as discardSuspiciousActivityQueue,
    flushSuspiciousActivityQueue
} from '@/main/services/suspicious-activity/queue';
import { resumeAllSync } from '@/main/services/sync/account';
import { isActivityQueuePaused } from '@/main/services/sync/activity-queue';
import {
    countPending as countControlQueuePending,
    discardPending as discardControlQueuePending,
    isControlQueuePaused,
    retryPending as retryControlQueuePending
} from '@/main/services/sync/control-queue';
import { isGitRemoteQueuePaused } from '@/main/services/sync/git-remote-queue';
import { isOnline } from '@/main/services/sync/heartbeat';
import { isMediaQueuePaused } from '@/main/services/sync/media-queue';
import { isSuspiciousActivityQueuePaused } from '@/main/services/sync/suspicious-activity-queue';
import { isUsbQueuePaused } from '@/main/services/sync/usb-queue';
import { forgetTimeboxState } from '@/main/services/timebox';
import {
    forgetTrackReminderState,
    startTrackReminder,
    stopTrackReminder
} from '@/main/services/track-reminder';
import { syncTrackReminderPreferences } from '@/main/services/track-reminder/preferences';
import { abandonTracking, pauseTracking, restoreTracking } from '@/main/services/tracking';
import {
    countPendingEvents as countPendingUsbEvents,
    discardAll as discardUsbQueue,
    flushUsbQueue
} from '@/main/services/usb/queue';
import { forgetKnownOrganizations } from '@/main/services/workspace';
import { emitSessionInvalidated, emitSessionUpdated } from './auth-events';
import { syncRestoredTracking } from './tracking';
import { emitTrackingStateChanged } from './tracking-events';

function pendingSyncCount(): number {
    const userId = readSession()?.userId;

    if (!userId) {
        return 0;
    }

    return (
        countControlQueuePending() +
        countScreenshotQueue(userId) +
        countActivityQueue(userId) +
        countPendingUsbEvents(userId) +
        countPendingGitRemoteEvents(userId) +
        countPendingSuspiciousOccurrences(userId)
    );
}

function isSyncPausedForAccount(): boolean {
    return (
        isControlQueuePaused() ||
        isMediaQueuePaused() ||
        isActivityQueuePaused() ||
        isUsbQueuePaused() ||
        isGitRemoteQueuePaused() ||
        isSuspiciousActivityQueuePaused()
    );
}

function discardAllPendingSync(): void {
    discardControlQueuePending();
    discardScreenshotQueue();
    discardActivityQueue();
    discardUsbQueue();
    discardGitRemoteQueue();
    discardSuspiciousActivityQueue();
}

function unknownError(): AuthError {
    return { code: AUTH_ERROR_CODE.UNKNOWN_ERROR };
}

function isMainWindowSender(
    event: IpcMainInvokeEvent,
    getWindow: () => BrowserWindow | null
): boolean {
    const win = getWindow();

    return win !== null && !win.isDestroyed() && event.sender === win.webContents;
}

async function signInWithChronos(getWindow: () => BrowserWindow | null): Promise<SignInResult> {
    const callback = await startSignIn();

    switch (callback.kind) {
        case 'cancelled':
            return { ok: false, error: { code: AUTH_ERROR_CODE.SIGN_IN_CANCELLED } };
        case 'failed':
            return { ok: false, error: { code: AUTH_ERROR_CODE.SIGN_IN_FAILED } };
        case 'open-failed':
            return { ok: false, error: unknownError() };
    }

    const result = await exchangeAuthorizationCode(callback.code, callback.codeVerifier);

    if (!result.ok) {
        console.error('[auth] sign-in code redemption failed', result.error.code);

        return { ok: false, error: result.error };
    }

    if (!writeSession(result.value)) {
        return { ok: false, error: unknownError() };
    }

    resumeSyncAfterSignIn(result.value.userId, getWindow);

    return { ok: true, session: toSessionSummary(result.value) };
}

function resumeSyncAfterSignIn(userId: string, getWindow: () => BrowserWindow | null): void {
    resumeAllSync();
    restoreTracking(userId);
    applyPersistedIdleEpisode();
    syncRestoredTracking(getWindow);
    void reconcileMonitoring();
    reconcileLiveConnection();
    void syncLanguage();
    void syncTrackReminderPreferences();
    startTrackReminder();
}

export function signOutCurrentSession(getWindow: () => BrowserWindow | null): void {
    const existing = readSession();

    stopCaptureTimer();
    stopActivityReportTimer();

    const idleStart = takePendingIdleInstant();

    if (idleStart) {
        pauseTracking(idleStart);
    }

    abandonTracking();
    stopIdleWatch();
    stopTrackReminder();
    forgetTrackReminderState();
    stopMonitoring();
    setActiveOrganizationSlug(null);
    forgetKnownOrganizations();
    forgetKnownCalendarEvents();
    clearEffectiveTimezone();
    forgetTimeboxState();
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
        await retryControlQueuePending();
        await retryQueuedActivityUploads();
        await Promise.all([
            retryQueuedUploads(),
            flushUsbQueue(),
            flushGitRemoteQueue(),
            flushSuspiciousActivityQueue()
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
    ipc.handle('auth:sign-in', async (event): Promise<SignInResult> => {
        if (!isMainWindowSender(event, getWindow)) {
            return { ok: false, error: unknownError() };
        }

        return signInWithChronos(getWindow);
    });

    ipc.handle('auth:cancel-sign-in', async (event): Promise<void> => {
        if (isMainWindowSender(event, getWindow)) {
            cancelSignIn();
        }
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

        if (member) {
            void syncLanguageIfStale(stored.token, member.language);
        }

        return {
            signedIn: true,
            email: member?.email ?? summary.email,
            name: member?.name ?? summary.name,
            avatar: member?.avatar === undefined ? summary.avatar : member.avatar,
            signInMethod: summary.signInMethod
        };
    });
}

export async function revalidateSessionOnResume(win: BrowserWindow | null): Promise<void> {
    const stored = readSession();

    if (!stored) {
        return;
    }

    const validation = await validateSession(stored.token);
    const current = readSession();

    if (!current || current.token !== stored.token) {
        return;
    }

    if (!validation.ok && validation.error.code === AUTH_ERROR_CODE.SESSION_EXPIRED) {
        clearSession();
        emitSessionInvalidated(win);
        stopLiveConnection();

        return;
    }

    if (!validation.ok) {
        return;
    }

    void syncLanguageIfStale(stored.token, validation.value.language);

    const refreshed = {
        ...stored,
        email: validation.value.email,
        name: validation.value.name ?? stored.name,
        avatar: validation.value.avatar === undefined ? stored.avatar : validation.value.avatar
    };

    writeSession(refreshed);

    emitSessionUpdated(win, toSessionSummary(refreshed));
}
