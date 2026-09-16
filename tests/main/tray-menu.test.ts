import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const pauseTracking = vi.fn();
const resumeTracking = vi.fn();
const applyTrackingTransition = vi.fn();
const applyTrackingSwitch = vi.fn();
const listOrganizationTasks = vi.fn();
const readSession = vi.fn();

interface MenuItem {
    label: string;
    enabled?: boolean;
    click?: () => void;
    submenu?: MenuItem[];
}

let lastTemplate: MenuItem[] = [];

class FakeTray {
    static instances: FakeTray[] = [];
    image: unknown;
    title = '';
    listeners: Record<string, () => Promise<void> | void> = {};

    constructor(image: unknown) {
        this.image = image;
        FakeTray.instances.push(this);
    }

    setImage(image: unknown): void {
        this.image = image;
    }

    setTitle(title: string): void {
        this.title = title;
    }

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
    }
}));

vi.mock('../../src/main/services/tracking', () => ({
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    getTracking: (...args: unknown[]) => getTracking(...args),
    pauseTracking: (...args: unknown[]) => pauseTracking(...args),
    resumeTracking: (...args: unknown[]) => resumeTracking(...args)
}));

vi.mock('../../src/main/ipc/tracking', () => ({
    applyTrackingTransition: (...args: unknown[]) => applyTrackingTransition(...args),
    applyTrackingSwitch: (...args: unknown[]) => applyTrackingSwitch(...args)
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: vi.fn()
}));

vi.mock('../../src/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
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
    const { initTray } = await import('../../src/main/native/tray');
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
    if (!item) throw new Error(`menu item "${label}" not found`);
    return item;
}

describe('tray quick controls', () => {
    beforeEach(() => {
        vi.resetModules();
        lastTemplate = [];
        FakeTray.instances = [];
        getSnapshot.mockReset();
        getTracking.mockReset();
        pauseTracking.mockReset();
        resumeTracking.mockReset();
        applyTrackingTransition.mockReset();
        applyTrackingSwitch.mockReset();
        readSession.mockReset();
        listOrganizationTasks.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [] });
        applyTrackingTransition.mockReturnValue({ ok: true, tracking: null });
    });

    it('offers Pause while running and calls pauseTracking through applyTrackingTransition', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await openTrayMenu();
        findItem('Pause').click?.();

        expect(applyTrackingTransition).toHaveBeenCalledWith(
            expect.any(Function),
            expect.any(Function)
        );

        const [transition] = applyTrackingTransition.mock.calls[0] as [() => void];
        transition();

        expect(pauseTracking).toHaveBeenCalledTimes(1);
        expect(resumeTracking).not.toHaveBeenCalled();
    });

    it('offers Resume while paused and calls resumeTracking through applyTrackingTransition', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));

        await openTrayMenu();
        findItem('Resume').click?.();

        const [transition] = applyTrackingTransition.mock.calls[0] as [() => void];
        transition();

        expect(resumeTracking).toHaveBeenCalledTimes(1);
        expect(pauseTracking).not.toHaveBeenCalled();
    });

    it('never offers a Stop action', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await openTrayMenu();

        expect(lastTemplate.some((item) => item.label === 'Stop')).toBe(false);
    });

    it('logs only the error code — never the raw error — when a transition fails', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));
        applyTrackingTransition.mockReturnValue({ ok: false, error: { code: 'not_running' } });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await openTrayMenu();
        findItem('Pause').click?.();

        expect(errorSpy).toHaveBeenCalledWith('[tray] transition failed', 'not_running');
        errorSpy.mockRestore();
    });

    it('brings the main window back from the tray', async () => {
        const openWindow = vi.fn();
        getSnapshot.mockReturnValue(null);

        const { initTray } = await import('../../src/main/native/tray');
        initTray(() => null, openWindow);

        await FakeTray.instances[0].listeners.click?.();
        findItem('Open Chronos').click?.();

        expect(openWindow).toHaveBeenCalledTimes(1);
    });

    it('offers only a way back to the window when there is no active session', async () => {
        getSnapshot.mockReturnValue(null);

        await openTrayMenu();

        expect(lastTemplate).toEqual([
            { label: 'No active session', enabled: false },
            { type: 'separator' },
            { label: 'Open Chronos', click: expect.any(Function) }
        ]);
    });
});
