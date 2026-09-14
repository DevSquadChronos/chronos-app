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

function workspaceTask(overrides: Record<string, unknown> = {}) {
    return {
        id: 777,
        title: 'Different task',
        project: { id: 2, name: 'Mobile App' },
        trackedSecondsToday: 0,
        ...overrides
    };
}

async function openTrayMenu(): Promise<void> {
    const { initTray } = await import('../../src/main/tray');
    initTray(() => null);

    const tray = FakeTray.instances[0];
    await tray.listeners.click?.();
}

function switchTaskSubmenu(): MenuItem[] {
    const item = lastTemplate.find((entry) => entry.label === 'Switch task');
    if (!item?.submenu) throw new Error('Switch task submenu not built');
    return item.submenu;
}

function projectSubmenu(projectLabel: string): MenuItem[] {
    const item = switchTaskSubmenu().find((entry) => entry.label === projectLabel);
    if (!item?.submenu) throw new Error(`project "${projectLabel}" submenu not built`);
    return item.submenu;
}

describe('tray switch-task submenu', () => {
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
    });

    it('builds the submenu only from the tracked session workspace', async () => {
        getSnapshot.mockReturnValue(snapshot({ organizationSlug: 'atlas-labs' }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 501, title: 'Offline sync' }),
                workspaceTask({ id: 777, title: 'Different task' })
            ]
        });

        await openTrayMenu();

        expect(listOrganizationTasks).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(listOrganizationTasks).not.toHaveBeenCalledWith('token-123', 'other-workspace');
        expect(projectSubmenu('Mobile App').map((item) => item.label)).toEqual([
            'Offline sync',
            'Different task'
        ]);
    });

    it('groups tasks under their own project, in first-seen order, instead of one flat list', async () => {
        getSnapshot.mockReturnValue(snapshot());
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 1, name: 'Mobile App' }
                }),
                workspaceTask({
                    id: 902,
                    title: 'Draft invoice',
                    project: { id: 2, name: 'Billing' }
                }),
                workspaceTask({
                    id: 903,
                    title: 'Reconcile payouts',
                    project: { id: 2, name: 'Billing' }
                })
            ]
        });

        await openTrayMenu();

        expect(switchTaskSubmenu().map((item) => item.label)).toEqual(['Mobile App', 'Billing']);
        expect(projectSubmenu('Mobile App').map((item) => item.label)).toEqual(['Offline sync']);
        expect(projectSubmenu('Billing').map((item) => item.label)).toEqual([
            'Draft invoice',
            'Reconcile payouts'
        ]);
    });

    it('truncates a task title that is too long for the submenu', async () => {
        getSnapshot.mockReturnValue(snapshot());
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({
                    id: 777,
                    title: 'A '.repeat(40).trim() + ' extremely long task title'
                })
            ]
        });

        await openTrayMenu();

        const label = projectSubmenu('Mobile App')[0].label;
        expect(label.length).toBeLessThanOrEqual(60);
        expect(label.endsWith('…')).toBe(true);
    });

    it('disables the entry for the task already being tracked', async () => {
        getSnapshot.mockReturnValue(snapshot({ task: { id: 501, title: 'Offline sync' } }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 501, title: 'Offline sync' }),
                workspaceTask({ id: 777, title: 'Different task' })
            ]
        });

        await openTrayMenu();

        const submenu = projectSubmenu('Mobile App');
        expect(submenu.find((item) => item.label === 'Offline sync')?.enabled).toBe(false);
        expect(submenu.find((item) => item.label === 'Different task')?.enabled).toBe(true);
    });

    it('switches to the selected task through applyTrackingSwitch, scoped to the current org', async () => {
        getSnapshot.mockReturnValue(snapshot({ organizationSlug: 'atlas-labs' }));
        getTracking.mockReturnValue({ memberId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [workspaceTask({ id: 777, title: 'Different task' })]
        });
        applyTrackingSwitch.mockReturnValue({ ok: true, tracking: null });

        await openTrayMenu();
        projectSubmenu('Mobile App')[0].click?.();

        expect(applyTrackingSwitch).toHaveBeenCalledWith(
            {
                organizationSlug: 'atlas-labs',
                taskId: 777,
                taskTitle: 'Different task',
                projectName: 'Mobile App'
            },
            'member-1',
            expect.any(Function)
        );
    });

    it('shows a disabled placeholder and logs the error code when the task list fails to load', async () => {
        getSnapshot.mockReturnValue(snapshot());
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await openTrayMenu();

        expect(switchTaskSubmenu()).toEqual([{ label: 'Unable to load tasks', enabled: false }]);
        expect(errorSpy).toHaveBeenCalledWith('[tray] task list failed', 'network_error');
        errorSpy.mockRestore();
    });
});
