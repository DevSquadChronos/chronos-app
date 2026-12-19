import { beforeEach, describe, expect, it, vi } from 'vitest';

const exchangeAuthorizationCode = vi.fn();
const revokeSession = vi.fn();
const validateSession = vi.fn();
const writeSession = vi.fn();
const readSession = vi.fn();
const clearSession = vi.fn();
const abandonTracking = vi.fn();
const restoreTracking = vi.fn();
const pauseTracking = vi.fn();
const takePendingIdleInstant = vi.fn();
const applyPersistedIdleEpisode = vi.fn();
const countControlQueuePending = vi.fn();
const startSignIn = vi.fn();
const cancelSignIn = vi.fn();
const resumeControlQueue = vi.fn();
const resumeMediaQueue = vi.fn();
const retryControlQueuePending = vi.fn();
const countScreenshotQueue = vi.fn();
const retryQueuedUploads = vi.fn();
const countActivityQueue = vi.fn();
const retryQueuedActivityUploads = vi.fn();
const stopActivityReportTimer = vi.fn();
const syncRestoredTracking = vi.fn();
const stopIdleWatch = vi.fn();
const startTrackReminder = vi.fn();
const stopTrackReminder = vi.fn();
const forgetTrackReminderState = vi.fn();
const stopCaptureTimer = vi.fn();
const trayListener = vi.fn();
const isOnline = vi.fn();
const isControlQueuePaused = vi.fn();
const isMediaQueuePaused = vi.fn();
const isActivityQueuePaused = vi.fn();
const discardControlQueuePending = vi.fn();
const discardScreenshotQueue = vi.fn();
const discardActivityQueue = vi.fn();
const countPendingUsbEvents = vi.fn();
const flushUsbQueue = vi.fn();
const discardUsbQueue = vi.fn();
const isUsbQueuePaused = vi.fn();
const stopMonitoring = vi.fn();
const reconcileMonitoring = vi.fn();
const countPendingGitRemoteEvents = vi.fn();
const flushGitRemoteQueue = vi.fn();
const discardGitRemoteQueue = vi.fn();
const isGitRemoteQueuePaused = vi.fn();
const countPendingSuspiciousOccurrences = vi.fn();
const flushSuspiciousActivityQueue = vi.fn();
const discardSuspiciousActivityQueue = vi.fn();
const isSuspiciousActivityQueuePaused = vi.fn();
const setActiveOrganization = vi.fn();
const forgetKnownOrganizations = vi.fn();
const forgetKnownCalendarEvents = vi.fn();
const clearEffectiveTimezone = vi.fn();
const clearMonitoringSettings = vi.fn();
const reconcileLiveConnection = vi.fn();
const syncLanguage = vi.fn();
const syncLanguageIfStale = vi.fn();
const stopLiveConnection = vi.fn();
const emitSessionUpdated = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test') }
}));

vi.mock('@/main/services/auth', () => ({
    exchangeAuthorizationCode: (...args: unknown[]) => exchangeAuthorizationCode(...args),
    revokeSession: (...args: unknown[]) => revokeSession(...args),
    validateSession: (...args: unknown[]) => validateSession(...args),
    toSessionSummary: (session: unknown) =>
        session ? { signedIn: true, ...(session as object) } : { signedIn: false }
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    writeSession: (...args: unknown[]) => writeSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args)
}));

vi.mock('@/main/services/tracking', () => ({
    abandonTracking: (...args: unknown[]) => abandonTracking(...args),
    restoreTracking: (...args: unknown[]) => restoreTracking(...args),
    pauseTracking: (...args: unknown[]) => pauseTracking(...args)
}));

vi.mock('@/main/services/idle', () => ({
    stopIdleWatch: (...args: unknown[]) => stopIdleWatch(...args),
    takePendingIdleInstant: (...args: unknown[]) => takePendingIdleInstant(...args),
    applyPersistedIdleEpisode: (...args: unknown[]) => applyPersistedIdleEpisode(...args)
}));

vi.mock('@/main/services/track-reminder', () => ({
    startTrackReminder: (...args: unknown[]) => startTrackReminder(...args),
    stopTrackReminder: (...args: unknown[]) => stopTrackReminder(...args),
    forgetTrackReminderState: (...args: unknown[]) => forgetTrackReminderState(...args)
}));

vi.mock('@/main/services/screenshot', () => ({
    stopCaptureTimer: (...args: unknown[]) => stopCaptureTimer(...args),
    countQueue: (...args: unknown[]) => countScreenshotQueue(...args),
    retryQueuedUploads: (...args: unknown[]) => retryQueuedUploads(...args),
    discardQueue: (...args: unknown[]) => discardScreenshotQueue(...args)
}));

vi.mock('@/main/services/activity-report', () => ({
    stopActivityReportTimer: (...args: unknown[]) => stopActivityReportTimer(...args),
    countQueue: (...args: unknown[]) => countActivityQueue(...args),
    retryQueuedUploads: (...args: unknown[]) => retryQueuedActivityUploads(...args),
    discardQueue: (...args: unknown[]) => discardActivityQueue(...args)
}));

vi.mock('@/main/services/chronos-sso', () => ({
    startSignIn: (...args: unknown[]) => startSignIn(...args),
    cancelSignIn: (...args: unknown[]) => cancelSignIn(...args)
}));

vi.mock('@/main/services/sync/control-queue', () => ({
    countPending: (...args: unknown[]) => countControlQueuePending(...args),
    resumeAccountSync: (...args: unknown[]) => resumeControlQueue(...args),
    retryPending: (...args: unknown[]) => retryControlQueuePending(...args),
    isControlQueuePaused: (...args: unknown[]) => isControlQueuePaused(...args),
    discardPending: (...args: unknown[]) => discardControlQueuePending(...args)
}));

vi.mock('@/main/services/sync/media-queue', () => ({
    resumeAccountSync: (...args: unknown[]) => resumeMediaQueue(...args),
    isMediaQueuePaused: (...args: unknown[]) => isMediaQueuePaused(...args)
}));

vi.mock('@/main/services/sync/activity-queue', () => ({
    resumeAccountSync: vi.fn(),
    isActivityQueuePaused: (...args: unknown[]) => isActivityQueuePaused(...args)
}));

vi.mock('@/main/services/sync/usb-queue', () => ({
    resumeAccountSync: vi.fn(),
    isUsbQueuePaused: (...args: unknown[]) => isUsbQueuePaused(...args)
}));

vi.mock('@/main/services/usb/queue', () => ({
    countPendingEvents: (...args: unknown[]) => countPendingUsbEvents(...args),
    flushUsbQueue: (...args: unknown[]) => flushUsbQueue(...args),
    discardAll: (...args: unknown[]) => discardUsbQueue(...args)
}));

vi.mock('@/main/services/git-remotes/queue', () => ({
    countPendingEvents: (...args: unknown[]) => countPendingGitRemoteEvents(...args),
    flushGitRemoteQueue: (...args: unknown[]) => flushGitRemoteQueue(...args),
    discardAll: (...args: unknown[]) => discardGitRemoteQueue(...args)
}));

vi.mock('@/main/services/suspicious-activity/queue', () => ({
    countPendingOccurrences: (...args: unknown[]) => countPendingSuspiciousOccurrences(...args),
    flushSuspiciousActivityQueue: (...args: unknown[]) => flushSuspiciousActivityQueue(...args),
    discardAll: (...args: unknown[]) => discardSuspiciousActivityQueue(...args)
}));

vi.mock('@/main/services/sync/suspicious-activity-queue', () => ({
    resumeAccountSync: vi.fn(),
    isSuspiciousActivityQueuePaused: (...args: unknown[]) =>
        isSuspiciousActivityQueuePaused(...args)
}));

vi.mock('@/main/services/sync/git-remote-queue', () => ({
    resumeAccountSync: vi.fn(),
    isGitRemoteQueuePaused: (...args: unknown[]) => isGitRemoteQueuePaused(...args)
}));

vi.mock('@/main/services/monitoring', () => ({
    stopMonitoring: (...args: unknown[]) => stopMonitoring(...args),
    reconcileMonitoring: (...args: unknown[]) => reconcileMonitoring(...args)
}));

vi.mock('@/main/services/active-organization', () => ({
    setActiveOrganizationSlug: (...args: unknown[]) => setActiveOrganization(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    clearMonitoringSettings: (...args: unknown[]) => clearMonitoringSettings(...args)
}));

vi.mock('@/main/services/workspace', () => ({
    forgetKnownOrganizations: (...args: unknown[]) => forgetKnownOrganizations(...args)
}));

vi.mock('@/main/services/effective-timezone', () => ({
    clearEffectiveTimezone: (...args: unknown[]) => clearEffectiveTimezone(...args)
}));

vi.mock('@/main/services/calendar-events', () => ({
    forgetKnownCalendarEvents: (...args: unknown[]) => forgetKnownCalendarEvents(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    isOnline: (...args: unknown[]) => isOnline(...args)
}));

vi.mock('@/main/ipc/auth-events', () => ({
    emitSessionInvalidated: vi.fn(),
    emitSessionUpdated: (...args: unknown[]) => emitSessionUpdated(...args)
}));

vi.mock('@/main/ipc/tracking', () => ({
    syncRestoredTracking: (...args: unknown[]) => syncRestoredTracking(...args)
}));

vi.mock('@/main/services/live-updates', () => ({
    reconcileLiveConnection: (...args: unknown[]) => reconcileLiveConnection(...args),
    stopLiveConnection: (...args: unknown[]) => stopLiveConnection(...args)
}));

vi.mock('@/main/services/language-sync', () => ({
    syncLanguage: (...args: unknown[]) => syncLanguage(...args),
    syncLanguageIfStale: (...args: unknown[]) => syncLanguageIfStale(...args)
}));

vi.mock('@/main/services/api', () => ({
    apiBaseUrl: () => 'http://localhost:8000'
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow> = createWindow()) {
    const { setTrayTrackingStateListener } = await import('@/main/ipc/tracking-events');
    setTrayTrackingStateListener(trayListener);

    const { registerAuthHandlers } = await import('@/main/ipc/auth');
    const handlers: Record<string, Handler> = {};

    registerAuthHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

const SESSION = {
    token: 'token-123',
    userId: 'member-1',
    email: 'member@example.com',
    name: 'Member',
    avatar: null,
    signInMethod: 'chronos',
    createdAt: '2026-09-04T13:00:00.000Z'
};

describe('auth IPC (DTT-103)', () => {
    beforeEach(() => {
        vi.resetModules();
        exchangeAuthorizationCode.mockReset();
        writeSession.mockReset();
        readSession.mockReset();
        clearSession.mockReset();
        restoreTracking.mockReset();
        pauseTracking.mockReset();
        takePendingIdleInstant.mockReset();
        takePendingIdleInstant.mockReturnValue(null);
        applyPersistedIdleEpisode.mockReset();
        countControlQueuePending.mockReset();
        resumeControlQueue.mockReset();
        resumeMediaQueue.mockReset();
        retryControlQueuePending.mockReset();
        countScreenshotQueue.mockReset();
        retryQueuedUploads.mockReset();
        countActivityQueue.mockReset();
        retryQueuedActivityUploads.mockReset();
        stopActivityReportTimer.mockReset();
        syncRestoredTracking.mockReset();
        startSignIn.mockReset();
        cancelSignIn.mockReset();
        abandonTracking.mockReset();
        stopIdleWatch.mockReset();
        startTrackReminder.mockReset();
        stopTrackReminder.mockReset();
        forgetTrackReminderState.mockReset();
        stopCaptureTimer.mockReset();
        trayListener.mockReset();
        revokeSession.mockReset();
        isOnline.mockReset();
        isControlQueuePaused.mockReset();
        isMediaQueuePaused.mockReset();
        isActivityQueuePaused.mockReset();
        discardControlQueuePending.mockReset();
        discardScreenshotQueue.mockReset();
        discardActivityQueue.mockReset();
        countPendingUsbEvents.mockReset().mockReturnValue(0);
        flushUsbQueue.mockReset().mockResolvedValue(undefined);
        discardUsbQueue.mockReset();
        isUsbQueuePaused.mockReset().mockReturnValue(false);
        stopMonitoring.mockReset();
        reconcileMonitoring.mockReset().mockResolvedValue(undefined);
        countPendingGitRemoteEvents.mockReset().mockReturnValue(0);
        flushGitRemoteQueue.mockReset().mockResolvedValue(undefined);
        discardGitRemoteQueue.mockReset();
        isGitRemoteQueuePaused.mockReset().mockReturnValue(false);
        countPendingSuspiciousOccurrences.mockReset().mockReturnValue(0);
        flushSuspiciousActivityQueue.mockReset().mockResolvedValue(undefined);
        discardSuspiciousActivityQueue.mockReset();
        isSuspiciousActivityQueuePaused.mockReset().mockReturnValue(false);
        setActiveOrganization.mockReset();
        forgetKnownOrganizations.mockReset();
        forgetKnownCalendarEvents.mockReset();
        clearEffectiveTimezone.mockReset();
        clearMonitoringSettings.mockReset();
        reconcileLiveConnection.mockReset();
        syncLanguage.mockReset();
        syncLanguageIfStale.mockReset();
        stopLiveConnection.mockReset();
        emitSessionUpdated.mockReset();

        startSignIn.mockResolvedValue({
            kind: 'code',
            code: 'auth-code',
            codeVerifier: 'verifier'
        });
        exchangeAuthorizationCode.mockResolvedValue({ ok: true, value: SESSION });
        writeSession.mockReturnValue(true);
        isOnline.mockReturnValue(true);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        countControlQueuePending.mockReturnValue(0);
        countScreenshotQueue.mockReturnValue(0);
        countActivityQueue.mockReturnValue(0);
        retryControlQueuePending.mockResolvedValue(undefined);
        retryQueuedUploads.mockResolvedValue(undefined);
        retryQueuedActivityUploads.mockResolvedValue(undefined);
        isControlQueuePaused.mockReturnValue(false);
        isMediaQueuePaused.mockReturnValue(false);
        isActivityQueuePaused.mockReturnValue(false);
    });

    describe('auth:sign-in (DTT-201)', () => {
        async function signIn() {
            const win = createWindow();
            const handlers = await register(win);

            return handlers['auth:sign-in']({ sender: win.webContents });
        }

        it('no longer registers the password or Google sign-in channels', async () => {
            const handlers = await register();

            expect(handlers['auth:sign-in-with-password']).toBeUndefined();
            expect(handlers['auth:sign-in-with-google']).toBeUndefined();
        });

        it('redeems the callback code with its verifier and stores the chronos session', async () => {
            const result = await signIn();

            expect(exchangeAuthorizationCode).toHaveBeenCalledWith('auth-code', 'verifier');
            expect(writeSession).toHaveBeenCalledWith(SESSION);
            expect(result).toMatchObject({
                ok: true,
                session: { signedIn: true, signInMethod: 'chronos' }
            });
        });

        it('starts the track reminder after sign-in', async () => {
            await signIn();

            expect(startTrackReminder).toHaveBeenCalledTimes(1);
        });

        it('resumes both sync queues and restores buffered tracking', async () => {
            await signIn();

            expect(resumeControlQueue).toHaveBeenCalledTimes(1);
            expect(resumeMediaQueue).toHaveBeenCalledTimes(1);
            expect(restoreTracking).toHaveBeenCalledWith('member-1');
            expect(syncRestoredTracking).toHaveBeenCalledTimes(1);
            expect(applyPersistedIdleEpisode.mock.invocationCallOrder[0]).toBeGreaterThan(
                restoreTracking.mock.invocationCallOrder[0]
            );
            expect(applyPersistedIdleEpisode.mock.invocationCallOrder[0]).toBeLessThan(
                syncRestoredTracking.mock.invocationCallOrder[0]
            );
        });

        it('reconciles USB and git remote monitoring and then the live connection, after tracking is restored', async () => {
            await signIn();

            expect(reconcileMonitoring).toHaveBeenCalledTimes(1);
            expect(reconcileLiveConnection).toHaveBeenCalledTimes(1);
            expect(syncRestoredTracking.mock.invocationCallOrder[0]).toBeLessThan(
                reconcileLiveConnection.mock.invocationCallOrder[0]
            );
        });

        it('reports the app language to the backend after sign-in', async () => {
            await signIn();

            expect(syncLanguage).toHaveBeenCalledTimes(1);
        });

        it('resumes sync on every fresh sign-in without an app restart', async () => {
            const win = createWindow();
            const handlers = await register(win);

            await handlers['auth:sign-in']({ sender: win.webContents });
            await handlers['auth:sign-in']({ sender: win.webContents });

            expect(restoreTracking).toHaveBeenCalledTimes(2);
        });

        it.each([
            ['cancelled', 'sign_in_cancelled'],
            ['failed', 'sign_in_failed'],
            ['open-failed', 'unknown_error']
        ])('maps a %s attempt to %s without redeeming anything', async (kind, code) => {
            startSignIn.mockResolvedValue({ kind });

            await expect(signIn()).resolves.toEqual({ ok: false, error: { code } });
            expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
            expect(writeSession).not.toHaveBeenCalled();
        });

        it('passes a redemption error through and resumes nothing', async () => {
            exchangeAuthorizationCode.mockResolvedValue({
                ok: false,
                error: { code: 'sign_in_failed' }
            });

            await expect(signIn()).resolves.toEqual({
                ok: false,
                error: { code: 'sign_in_failed' }
            });
            expect(writeSession).not.toHaveBeenCalled();
            expect(restoreTracking).not.toHaveBeenCalled();
            expect(resumeControlQueue).not.toHaveBeenCalled();
            expect(reconcileLiveConnection).not.toHaveBeenCalled();
        });

        it('resumes nothing when the session fails to persist locally', async () => {
            writeSession.mockReturnValue(false);

            await expect(signIn()).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(restoreTracking).not.toHaveBeenCalled();
        });

        it('refuses a sender other than the main window without starting an attempt', async () => {
            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-in']({ sender: { id: 'tray' } })).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(startSignIn).not.toHaveBeenCalled();
        });
    });

    describe('auth:cancel-sign-in (DTT-201)', () => {
        it('cancels the pending attempt for the main window', async () => {
            const win = createWindow();
            const handlers = await register(win);

            await expect(
                handlers['auth:cancel-sign-in']({ sender: win.webContents })
            ).resolves.toBeUndefined();
            expect(cancelSignIn).toHaveBeenCalledTimes(1);
        });

        it('ignores a sender other than the main window', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:cancel-sign-in']({ sender: { id: 'tray' } });

            expect(cancelSignIn).not.toHaveBeenCalled();
        });
    });

    it('keeps a legacy Google session signed in on get-session', async () => {
        readSession.mockReturnValue({ ...SESSION, signInMethod: 'google' });
        validateSession.mockResolvedValue({
            ok: true,
            value: { email: 'member@example.com', name: 'Member', avatar: null }
        });

        const handlers = await register();

        await expect(handlers['auth:get-session']({})).resolves.toMatchObject({
            signedIn: true,
            signInMethod: 'google'
        });
    });

    it('uses the latest avatar even when the uploaded icon was removed', async () => {
        readSession.mockReturnValue({ ...SESSION, avatar: 'https://old.example/icon.webp' });
        validateSession.mockResolvedValue({
            ok: true,
            value: { email: 'member@example.com', name: 'Member', avatar: null }
        });

        const handlers = await register();

        await expect(handlers['auth:get-session']({})).resolves.toMatchObject({
            signedIn: true,
            avatar: null
        });
    });

    it('closes the live connection when the stored session has expired on get-session', async () => {
        validateSession.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const handlers = await register();
        await handlers['auth:get-session']({});

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(stopLiveConnection).toHaveBeenCalledTimes(1);
    });

    it('keeps the live connection when get-session only fails on the network', async () => {
        validateSession.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        const handlers = await register();
        await handlers['auth:get-session']({});

        expect(stopLiveConnection).not.toHaveBeenCalled();
    });

    it('refreshes the profile when the avatar was removed in the web app', async () => {
        readSession.mockReturnValue({ ...SESSION, avatar: 'https://old.example/icon.webp' });
        validateSession.mockResolvedValue({
            ok: true,
            value: { email: 'member@example.com', name: 'Member', avatar: null }
        });

        const win = createWindow();
        const { revalidateSessionOnResume } = await import('@/main/ipc/auth');
        await revalidateSessionOnResume(win as never);

        expect(writeSession).toHaveBeenCalledWith({ ...SESSION, avatar: null });
        expect(emitSessionUpdated).toHaveBeenCalledWith(
            win,
            expect.objectContaining({ signedIn: true, avatar: null })
        );
    });

    it('closes the live connection when resume revalidation finds an expired session', async () => {
        validateSession.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const { revalidateSessionOnResume } = await import('@/main/ipc/auth');
        await revalidateSessionOnResume(createWindow() as never);

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(stopLiveConnection).toHaveBeenCalledTimes(1);
    });

    describe('auth:sign-out', () => {
        it('stops the track reminder and forgets its state on sign-out', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(stopTrackReminder).toHaveBeenCalledTimes(1);
            expect(forgetTrackReminderState).toHaveBeenCalledTimes(1);
            expect(stopIdleWatch.mock.invocationCallOrder[0]).toBeLessThan(
                stopTrackReminder.mock.invocationCallOrder[0]
            );
            expect(stopTrackReminder.mock.invocationCallOrder[0]).toBeLessThan(
                clearSession.mock.invocationCallOrder[0]
            );
        });

        it('takes the idle watch and the capture timer down with the session', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(abandonTracking).toHaveBeenCalledTimes(1);
            expect(stopIdleWatch).toHaveBeenCalledTimes(1);
            expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);

            expect(stopActivityReportTimer.mock.invocationCallOrder[0]).toBeLessThan(
                abandonTracking.mock.invocationCallOrder[0]
            );
        });

        it('pauses back at the idle start before abandoning when the idle prompt is open', async () => {
            const idleStart = { iso: '2026-09-04T12:55:00.000Z', mono: 500 };

            takePendingIdleInstant.mockReturnValue(idleStart);

            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(pauseTracking).toHaveBeenCalledWith(idleStart);
            expect(pauseTracking.mock.invocationCallOrder[0]).toBeLessThan(
                abandonTracking.mock.invocationCallOrder[0]
            );
        });

        it('leaves the session as it is when no idle prompt is open', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(pauseTracking).not.toHaveBeenCalled();
        });

        it('tells the menu bar that tracking ended', async () => {
            const win = createWindow();
            const handlers = await register(win);

            await handlers['auth:sign-out']({}, {});

            expect(trayListener).toHaveBeenCalledWith(null);
            expect(win.webContents.send).toHaveBeenCalledWith('tracking:on-state-changed', null);
        });

        it('runs the same sequence when the tray signs out without the renderer', async () => {
            const win = createWindow();
            const { setTrayTrackingStateListener } = await import('@/main/ipc/tracking-events');
            setTrayTrackingStateListener(trayListener);

            const { signOutCurrentSession } = await import('@/main/ipc/auth');
            signOutCurrentSession(() => win as never);

            expect(abandonTracking).toHaveBeenCalledTimes(1);
            expect(stopIdleWatch).toHaveBeenCalledTimes(1);
            expect(stopCaptureTimer).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);
            expect(revokeSession).toHaveBeenCalledWith('token-123');
            expect(trayListener).toHaveBeenCalledWith(null);
        });

        it('closes the live connection as part of every sign-out', async () => {
            const handlers = await register();

            await handlers['auth:sign-out']({}, {});

            expect(stopLiveConnection).toHaveBeenCalledTimes(1);
        });

        it('closes the live connection when the tray signs out without the renderer', async () => {
            const { signOutCurrentSession } = await import('@/main/ipc/auth');
            signOutCurrentSession(() => createWindow() as never);

            expect(stopLiveConnection).toHaveBeenCalledTimes(1);
        });

        it('stops watching even when nobody was signed in', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(stopIdleWatch).toHaveBeenCalledTimes(1);
            expect(trayListener).toHaveBeenCalledWith(null);
            expect(revokeSession).not.toHaveBeenCalled();
        });

        it('drains pending work before signing out, and completes once it clears (US5)', async () => {
            countControlQueuePending.mockReturnValue(1);
            retryControlQueuePending.mockImplementation(async () => {
                countControlQueuePending.mockReturnValue(0);
            });

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });

            expect(retryControlQueuePending).toHaveBeenCalledTimes(1);
            expect(retryQueuedUploads).toHaveBeenCalledTimes(1);
            expect(retryQueuedActivityUploads).toHaveBeenCalledTimes(1);
            expect(abandonTracking).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);
        });

        it('syncs the sessions before the data that depends on them when draining', async () => {
            const order: string[] = [];
            countControlQueuePending.mockReturnValue(1);
            retryControlQueuePending.mockImplementation(async () => {
                order.push('sessions:start');
                await new Promise((resolve) => setTimeout(resolve, 5));
                order.push('sessions:end');
                countControlQueuePending.mockReturnValue(0);
            });
            retryQueuedUploads.mockImplementation(async () => void order.push('screenshots'));
            retryQueuedActivityUploads.mockImplementation(async () => void order.push('activity'));

            const handlers = await register(createWindow());
            await handlers['auth:sign-out']({}, {});

            expect(order.slice(0, 2)).toEqual(['sessions:start', 'sessions:end']);
            expect(order.slice(2).sort()).toEqual(['activity', 'screenshots']);
        });

        it('blocks sign-out and keeps the session alive when pending work will not sync (US5)', async () => {
            countControlQueuePending.mockReturnValue(1);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 1 }
            });

            expect(abandonTracking).not.toHaveBeenCalled();
            expect(clearSession).not.toHaveBeenCalled();
            expect(revokeSession).not.toHaveBeenCalled();
        });

        it('discards pending work and signs out anyway when sync is paused for an account-level reason', async () => {
            countActivityQueue.mockReturnValue(1);
            isActivityQueuePaused.mockReturnValue(true);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });

            expect(discardActivityQueue).toHaveBeenCalledTimes(1);
            expect(clearSession).toHaveBeenCalledTimes(1);
        });

        it('does not discard anything when the block is not paused for account reasons', async () => {
            countActivityQueue.mockReturnValue(1);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 1 }
            });

            expect(discardActivityQueue).not.toHaveBeenCalled();
            expect(discardScreenshotQueue).not.toHaveBeenCalled();
            expect(discardControlQueuePending).not.toHaveBeenCalled();
        });

        it('counts pending screenshots toward the block too (US5)', async () => {
            countScreenshotQueue.mockReturnValue(2);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 2 }
            });
        });

        it('counts pending activity reports toward the block too (US5)', async () => {
            countActivityQueue.mockReturnValue(1);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 1 }
            });
        });

        it("counts only the signed-in member's queued data toward the block (DTT-360)", async () => {
            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });

            for (const count of [
                countScreenshotQueue,
                countActivityQueue,
                countPendingUsbEvents,
                countPendingGitRemoteEvents,
                countPendingSuspiciousOccurrences
            ]) {
                expect(count).toHaveBeenCalledWith('member-1');
            }
        });

        it('stops the activity report timer alongside the capture timer', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(stopActivityReportTimer).toHaveBeenCalledTimes(1);
        });

        it('blocks sign-out immediately when offline, without draining any queue', async () => {
            isOnline.mockReturnValue(false);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'offline', pendingCount: 0 }
            });

            expect(retryControlQueuePending).not.toHaveBeenCalled();
            expect(retryQueuedUploads).not.toHaveBeenCalled();
            expect(retryQueuedActivityUploads).not.toHaveBeenCalled();
            expect(abandonTracking).not.toHaveBeenCalled();
            expect(clearSession).not.toHaveBeenCalled();
        });

        it('reports the pending count alongside the offline block', async () => {
            isOnline.mockReturnValue(false);
            countActivityQueue.mockReturnValue(1);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'offline', pendingCount: 1 }
            });
        });

        it('skips the drain attempt entirely when nothing is pending', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(retryControlQueuePending).not.toHaveBeenCalled();
            expect(retryQueuedUploads).not.toHaveBeenCalled();
            expect(retryQueuedActivityUploads).not.toHaveBeenCalled();
        });

        it('stops USB and git remote monitoring and forgets the active organization with the session', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(stopMonitoring).toHaveBeenCalledTimes(1);
            expect(setActiveOrganization).toHaveBeenCalledWith(null);
            expect(forgetKnownOrganizations).toHaveBeenCalledTimes(1);
            expect(forgetKnownCalendarEvents).toHaveBeenCalledTimes(1);
            expect(clearMonitoringSettings).toHaveBeenCalledTimes(1);
        });

        it('forgets the cached effective timezone with the session', async () => {
            const handlers = await register(createWindow());

            await handlers['auth:sign-out']({}, {});

            expect(clearEffectiveTimezone).toHaveBeenCalledTimes(1);
        });

        it('counts pending USB events (not file rows) toward the block', async () => {
            countPendingUsbEvents.mockReturnValue(2);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 2 }
            });
        });

        it('drains the USB queue before deciding', async () => {
            countPendingUsbEvents.mockReturnValue(1);
            flushUsbQueue.mockImplementation(async () => {
                countPendingUsbEvents.mockReturnValue(0);
            });

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(flushUsbQueue).toHaveBeenCalledTimes(1);
        });

        it('discards the USB queue when sync is paused for an account-level reason', async () => {
            countPendingUsbEvents.mockReturnValue(1);
            isUsbQueuePaused.mockReturnValue(true);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(discardUsbQueue).toHaveBeenCalledTimes(1);
        });

        it('counts pending git remote events toward the block', async () => {
            countPendingGitRemoteEvents.mockReturnValue(3);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 3 }
            });
        });

        it('drains the git remote queue before deciding', async () => {
            countPendingGitRemoteEvents.mockReturnValue(1);
            flushGitRemoteQueue.mockImplementation(async () => {
                countPendingGitRemoteEvents.mockReturnValue(0);
            });

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(flushGitRemoteQueue).toHaveBeenCalledTimes(1);
        });

        it('discards the git remote queue when sync is paused for an account-level reason', async () => {
            countPendingGitRemoteEvents.mockReturnValue(1);
            isGitRemoteQueuePaused.mockReturnValue(true);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(discardGitRemoteQueue).toHaveBeenCalledTimes(1);
        });

        it('counts pending suspicious activity occurrences toward the block', async () => {
            countPendingSuspiciousOccurrences.mockReturnValue(2);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({
                ok: false,
                error: { code: 'sync_pending', pendingCount: 2 }
            });
        });

        it('drains the suspicious activity queue before deciding', async () => {
            countPendingSuspiciousOccurrences.mockReturnValue(1);
            flushSuspiciousActivityQueue.mockImplementation(async () => {
                countPendingSuspiciousOccurrences.mockReturnValue(0);
            });

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(flushSuspiciousActivityQueue).toHaveBeenCalledTimes(1);
            expect(discardSuspiciousActivityQueue).not.toHaveBeenCalled();
        });

        it('discards the suspicious activity queue when sync is paused for an account-level reason', async () => {
            countPendingSuspiciousOccurrences.mockReturnValue(1);
            isSuspiciousActivityQueuePaused.mockReturnValue(true);

            const handlers = await register(createWindow());

            await expect(handlers['auth:sign-out']({}, {})).resolves.toEqual({ ok: true });
            expect(discardSuspiciousActivityQueue).toHaveBeenCalledTimes(1);
        });
    });
});

describe('auth events (real emitters)', () => {
    async function loadEvents() {
        return vi.importActual<typeof import('@/main/ipc/auth-events')>('@/main/ipc/auth-events');
    }

    function windowWith(destroyed = false) {
        return {
            isDestroyed: () => destroyed,
            webContents: { send: vi.fn() }
        };
    }

    it('pushes the signed-out event with a null payload', async () => {
        const { emitSignedOut } = await loadEvents();
        const win = windowWith();

        emitSignedOut(win as never);

        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-signed-out', null);
    });

    it('pushes the updated session summary', async () => {
        const { emitSessionUpdated } = await loadEvents();
        const win = windowWith();
        const summary = {
            signedIn: true,
            email: 'member@example.com',
            name: 'Member',
            avatar: null,
            signInMethod: 'chronos' as const
        };

        emitSessionUpdated(win as never, summary);

        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-updated', summary);
    });

    it('pushes the session-invalidated event with the expired reason', async () => {
        const { emitSessionInvalidated } = await loadEvents();
        const win = windowWith();

        emitSessionInvalidated(win as never);

        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
    });

    it('does nothing when there is no window to push to', async () => {
        const { emitSignedOut, emitSessionInvalidated } = await loadEvents();

        expect(() => {
            emitSignedOut(null);
            emitSessionInvalidated(null);
        }).not.toThrow();
    });

    it('does not send to a destroyed window', async () => {
        const { emitSignedOut, emitSessionInvalidated } = await loadEvents();
        const win = windowWith(true);

        emitSignedOut(win as never);
        emitSessionInvalidated(win as never);

        expect(win.webContents.send).not.toHaveBeenCalled();
    });
});
