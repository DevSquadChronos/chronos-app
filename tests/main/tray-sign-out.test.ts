import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalPlatform = process.platform;

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const pauseTrackedSession = vi.fn();
const resumeTrackedSession = vi.fn();
const applyTrackingSwitch = vi.fn();
const listOrganizationTasks = vi.fn();
const readSession = vi.fn();
const showMessageBox = vi.fn();
const quit = vi.fn();
const attemptSignOut = vi.fn();
const emitSignedOut = vi.fn();
const isOnline = vi.fn();

interface MenuItem {
    label?: string;
    type?: string;
    enabled?: boolean;
    click?: () => void;
    submenu?: MenuItem[];
}

let lastTemplate: MenuItem[] = [];

class FakeTray {
    static instances: FakeTray[] = [];
    listeners: Record<string, () => Promise<void> | void> = {};

    constructor() {
        FakeTray.instances.push(this);
    }

    setImage(): void {}

    setTitle(): void {}

    setToolTip(): void {}

    on(event: string, callback: () => Promise<void> | void): void {
        this.listeners[event] = callback;
    }

    popUpContextMenu(): void {}

    destroy(): void {}
}

vi.mock('electron', () => ({
    Tray: FakeTray,
    Menu: {
        buildFromTemplate: vi.fn((template: MenuItem[]) => {
            lastTemplate = template;

            return { template };
        })
    },
    nativeImage: {
        createFromPath: vi.fn((path: string) => ({ path, setTemplateImage: vi.fn() }))
    },
    dialog: {
        showMessageBox: (...args: unknown[]) => showMessageBox(...args)
    },
    app: {
        quit: (...args: unknown[]) => quit(...args)
    }
}));

vi.mock('@/main/services/tracking', () => ({
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    getTracking: (...args: unknown[]) => getTracking(...args)
}));

vi.mock('@/main/ipc/tracking', () => ({
    pauseTrackedSession: (...args: unknown[]) => pauseTrackedSession(...args),
    resumeTrackedSession: (...args: unknown[]) => resumeTrackedSession(...args),
    applyTrackingSwitch: (...args: unknown[]) => applyTrackingSwitch(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

vi.mock('@/main/ipc/auth', () => ({
    attemptSignOut: (...args: unknown[]) => attemptSignOut(...args)
}));

vi.mock('@/main/ipc/auth-events', () => ({
    emitSignedOut: (...args: unknown[]) => emitSignedOut(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    isOnline: (...args: unknown[]) => isOnline(...args)
}));

function snapshot(overrides: Record<string, unknown> = {}) {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: Date.now(),
        syncState: 'pending',
        ...overrides
    };
}

async function openTrayMenu(): Promise<FakeTray> {
    const { initTray } = await import('@/main/native/tray');
    initTray(
        () => null,
        () => {}
    );

    const tray = FakeTray.instances[0];
    await tray.listeners.click?.();

    return tray;
}

function findItem(label: string): MenuItem {
    const item = lastTemplate.find((entry) => entry.label === label);

    if (!item) {
        throw new Error(`menu item "${label}" not found`);
    }

    return item;
}

async function clickSignOut(): Promise<void> {
    await openTrayMenu();
    await findItem('Sign out').click?.();
}

describe('tray sign out', () => {
    afterEach(() => {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    beforeEach(() => {
        Object.defineProperty(process, 'platform', { value: 'linux' });
        vi.resetModules();
        lastTemplate = [];
        FakeTray.instances = [];
        getSnapshot.mockReset();
        getTracking.mockReset();
        pauseTrackedSession.mockReset();
        resumeTrackedSession.mockReset();
        applyTrackingSwitch.mockReset();
        readSession.mockReset();
        listOrganizationTasks.mockReset();
        showMessageBox.mockReset();
        quit.mockReset();
        attemptSignOut.mockReset();
        emitSignedOut.mockReset();
        isOnline.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [] });
        pauseTrackedSession.mockReturnValue({ ok: true, tracking: null });
        showMessageBox.mockResolvedValue({ response: 1 });
        isOnline.mockReturnValue(true);
        attemptSignOut.mockResolvedValue({ ok: true });
    });

    it('pauses a running session before signing out, so the tracked time is persisted first', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(pauseTrackedSession).toHaveBeenCalledTimes(1);
        expect(attemptSignOut).toHaveBeenCalledTimes(1);
        expect(pauseTrackedSession.mock.invocationCallOrder[0]).toBeLessThan(
            attemptSignOut.mock.invocationCallOrder[0]
        );
    });

    it('tells an open window it is signed out now', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(emitSignedOut).toHaveBeenCalledTimes(1);
    });

    it('asks for confirmation before touching anything', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(showMessageBox).toHaveBeenCalledTimes(1);
        expect(showMessageBox.mock.invocationCallOrder[0]).toBeLessThan(
            pauseTrackedSession.mock.invocationCallOrder[0]
        );
    });

    it('changes nothing when the confirmation is cancelled', async () => {
        showMessageBox.mockResolvedValue({ response: 0 });
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(pauseTrackedSession).not.toHaveBeenCalled();
        expect(attemptSignOut).not.toHaveBeenCalled();
        expect(emitSignedOut).not.toHaveBeenCalled();
    });

    it('ignores a second Sign out while the confirmation is still open', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        let release: ((value: { response: number }) => void) | null = null;
        showMessageBox.mockReturnValue(
            new Promise<{ response: number }>((resolve) => {
                release = resolve;
            })
        );

        await openTrayMenu();
        const signOut = findItem('Sign out').click;

        const first = signOut?.() as unknown as Promise<void>;
        const second = signOut?.() as unknown as Promise<void>;

        release?.({ response: 1 });
        await first;
        await second;

        expect(showMessageBox).toHaveBeenCalledTimes(1);
        expect(attemptSignOut).toHaveBeenCalledTimes(1);
    });

    it('signs out a paused session without pausing it again', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));

        await clickSignOut();

        expect(pauseTrackedSession).not.toHaveBeenCalled();
        expect(attemptSignOut).toHaveBeenCalledTimes(1);
    });

    it('signs out when there is no active session at all', async () => {
        getSnapshot.mockReturnValue(null);

        await clickSignOut();

        expect(pauseTrackedSession).not.toHaveBeenCalled();
        expect(attemptSignOut).toHaveBeenCalledTimes(1);
    });

    it('warns that the timer will be paused only when one is running', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));
        await clickSignOut();

        const running = showMessageBox.mock.calls[0][0] as { message: string; detail: string };
        expect(running.message).toBe('Pause tracking and sign out?');
        expect(running.detail).toContain('pauses it first');

        vi.resetModules();
        lastTemplate = [];
        FakeTray.instances = [];
        showMessageBox.mockClear();
        getSnapshot.mockReturnValue(null);

        await clickSignOut();

        const idle = showMessageBox.mock.calls[0][0] as { message: string; detail: string };
        expect(idle.message).toBe('Sign out?');
        expect(idle.detail).not.toContain('pauses it first');
    });

    it('lets Esc and dismissal mean cancel', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        const options = showMessageBox.mock.calls[0][0] as {
            buttons: string[];
            defaultId: number;
            cancelId: number;
        };
        expect(options.buttons[options.cancelId]).toBe('Cancel');
        expect(options.defaultId).toBe(options.cancelId);
    });

    it('blocks sign-out entirely while offline, without asking to confirm', async () => {
        isOnline.mockReturnValue(false);
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(showMessageBox).toHaveBeenCalledTimes(1);
        const options = showMessageBox.mock.calls[0][0] as { message: string; buttons: string[] };
        expect(options.message).toBe("You're offline");
        expect(options.buttons).toEqual(['OK']);
        expect(pauseTrackedSession).not.toHaveBeenCalled();
        expect(attemptSignOut).not.toHaveBeenCalled();
        expect(emitSignedOut).not.toHaveBeenCalled();
    });

    it('ignores a second Sign out while the offline notice is still open', async () => {
        isOnline.mockReturnValue(false);
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        let release: ((value: { response: number }) => void) | null = null;
        showMessageBox.mockReturnValue(
            new Promise<{ response: number }>((resolve) => {
                release = resolve;
            })
        );

        await openTrayMenu();
        const signOut = findItem('Sign out').click;

        const first = signOut?.() as unknown as Promise<void>;
        const second = signOut?.() as unknown as Promise<void>;

        release?.({ response: 0 });
        await first;
        await second;

        expect(showMessageBox).toHaveBeenCalledTimes(1);
        expect(attemptSignOut).not.toHaveBeenCalled();
    });

    it('blocks sign-out and keeps the session alive when pending work will not sync', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));
        attemptSignOut.mockResolvedValue({
            ok: false,
            error: { code: 'sync_pending', pendingCount: 2 }
        });

        await clickSignOut();

        expect(attemptSignOut).toHaveBeenCalledTimes(1);
        expect(emitSignedOut).not.toHaveBeenCalled();
        const options = showMessageBox.mock.calls[1][0] as { message: string; detail: string };
        expect(options.message).toBe("Can't sign out yet");
        expect(options.detail).toContain('2 unsynced items');
    });

    it('blocks sign-out when connectivity drops between confirming and draining the queue', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));
        attemptSignOut.mockResolvedValue({
            ok: false,
            error: { code: 'offline', pendingCount: 1 }
        });

        await clickSignOut();

        expect(emitSignedOut).not.toHaveBeenCalled();
        const options = showMessageBox.mock.calls[1][0] as { message: string };
        expect(options.message).toBe("You're offline");
    });

    it('opens the confirmation without a parent window, so it works with the window closed', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await clickSignOut();

        expect(showMessageBox).toHaveBeenCalledTimes(1);
        expect(showMessageBox.mock.calls[0]).toHaveLength(1);
    });
});
