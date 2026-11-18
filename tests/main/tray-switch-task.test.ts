import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalPlatform = process.platform;

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const pauseTrackedSession = vi.fn();
const resumeTrackedSession = vi.fn();
const applyTrackingSwitch = vi.fn();
const listOrganizationTasks = vi.fn();
const readSession = vi.fn();

interface MenuItem {
    label?: string;
    type?: string;
    checked?: boolean;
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
    },
    dialog: { showMessageBox: vi.fn() },
    app: { quit: vi.fn() }
}));

vi.mock('@/main/ipc/auth', () => ({
    signOutCurrentSession: vi.fn()
}));

vi.mock('@/main/ipc/auth-events', () => ({
    emitSignedOut: vi.fn()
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

function snapshot(overrides: Record<string, unknown> = {}) {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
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
    const { initTray } = await import('@/main/native/tray');
    initTray(
        () => null,
        () => {}
    );

    const tray = FakeTray.instances[0];
    await tray.listeners.click?.();
}

function taskListItems(): MenuItem[] {
    const trailingStart = lastTemplate.findIndex((item) => item.label === 'Open Chronos') - 1;

    return lastTemplate.slice(2, trailingStart);
}

describe('tray task list', () => {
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

        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
    });

    it('is a single flat dropdown — no "Switch task" submenu level', async () => {
        getSnapshot.mockReturnValue(snapshot({ organizationSlug: 'atlas-labs' }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 501, title: 'Offline sync' }),
                workspaceTask({ id: 777, title: 'Different task' })
            ]
        });

        await openTrayMenu();

        expect(lastTemplate.some((item) => item.label === 'Switch task')).toBe(false);
        expect(taskListItems().every((item) => !('submenu' in item))).toBe(true);
    });

    it('fetches the workspace task list once and reuses it across menu openings', async () => {
        getSnapshot.mockReturnValue(snapshot({ organizationSlug: 'atlas-labs' }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [workspaceTask({ id: 501, title: 'Offline sync' })]
        });

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];
        await tray.listeners.click?.();
        await tray.listeners.click?.();

        expect(listOrganizationTasks).toHaveBeenCalledTimes(1);
    });

    it('lists tasks only from the tracked session workspace', async () => {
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
        expect(taskListItems().map((item) => item.label)).toEqual([
            'Mobile App',
            'Offline sync',
            'Different task'
        ]);
    });

    it('groups tasks under a project header, separated between projects, in first-seen order', async () => {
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

        const items = taskListItems();

        expect(items.map((item) => item.label ?? `[${item.type}]`)).toEqual([
            'Mobile App',
            'Offline sync',
            '[separator]',
            'Billing',
            'Draft invoice',
            'Reconcile payouts'
        ]);
        expect(items[0].enabled).toBe(false);
    });

    it('truncates a task title that is too long for the menu', async () => {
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

        const label = taskListItems()[1].label as string;
        expect(label.length).toBeLessThanOrEqual(36);
        expect(label.endsWith('…')).toBe(true);
    });

    it('marks the task already being tracked with a checkmark instead of a click handler', async () => {
        getSnapshot.mockReturnValue(snapshot({ task: { id: 501, title: 'Offline sync' } }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 501, title: 'Offline sync' }),
                workspaceTask({ id: 777, title: 'Different task' })
            ]
        });

        await openTrayMenu();

        const tracked = taskListItems().find((item) => item.label === 'Offline sync');
        const other = taskListItems().find((item) => item.label === 'Different task');

        expect(tracked).toMatchObject({ type: 'checkbox', checked: true, enabled: false });
        expect(tracked?.click).toBeUndefined();
        expect(other?.click).toBeTypeOf('function');
    });

    it('switches to the selected task in a single click, scoped to the current org', async () => {
        getSnapshot.mockReturnValue(snapshot({ organizationSlug: 'atlas-labs' }));
        getTracking.mockReturnValue({ userId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [workspaceTask({ id: 777, title: 'Different task' })]
        });
        applyTrackingSwitch.mockReturnValue({ ok: true, tracking: null });

        await openTrayMenu();

        const item = taskListItems().find((entry) => entry.label === 'Different task');
        item?.click?.();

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

    it('shows only the first 3 tasks of a project, plus a "More" entry for the rest', async () => {
        getSnapshot.mockReturnValue(snapshot({ task: { id: 999, title: 'Elsewhere' } }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 1, title: 'Task 1' }),
                workspaceTask({ id: 2, title: 'Task 2' }),
                workspaceTask({ id: 3, title: 'Task 3' }),
                workspaceTask({ id: 4, title: 'Task 4' }),
                workspaceTask({ id: 5, title: 'Task 5' })
            ]
        });

        await openTrayMenu();

        const items = taskListItems();
        const visibleLabels = items.slice(1, 4).map((item) => item.label);
        const more = items[4];

        expect(visibleLabels).toEqual(['Task 1', 'Task 2', 'Task 3']);
        expect(more.label).toBe('More… (2)');
        expect(more.submenu?.map((item) => item.label)).toEqual(['Task 4', 'Task 5']);
    });

    it('clicking a task inside "More" still switches to it', async () => {
        getSnapshot.mockReturnValue(
            snapshot({ task: { id: 999, title: 'Elsewhere' }, organizationSlug: 'atlas-labs' })
        );
        getTracking.mockReturnValue({ userId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 1, title: 'Task 1' }),
                workspaceTask({ id: 2, title: 'Task 2' }),
                workspaceTask({ id: 3, title: 'Task 3' }),
                workspaceTask({ id: 4, title: 'Task 4' })
            ]
        });
        applyTrackingSwitch.mockReturnValue({ ok: true, tracking: null });

        await openTrayMenu();

        const more = taskListItems()[4];
        more.submenu?.find((item) => item.label === 'Task 4')?.click?.();

        expect(applyTrackingSwitch).toHaveBeenCalledWith(
            expect.objectContaining({ taskId: 4 }),
            'member-1',
            expect.any(Function)
        );
    });

    it('does not hide the tracked task inside "More" — swaps it into the visible preview', async () => {
        getSnapshot.mockReturnValue(snapshot({ task: { id: 5, title: 'Task 5' } }));
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 1, title: 'Task 1' }),
                workspaceTask({ id: 2, title: 'Task 2' }),
                workspaceTask({ id: 3, title: 'Task 3' }),
                workspaceTask({ id: 4, title: 'Task 4' }),
                workspaceTask({ id: 5, title: 'Task 5' })
            ]
        });

        await openTrayMenu();

        const items = taskListItems();
        const visible = items.slice(1, 4);
        const trackedItem = visible.find((item) => item.label === 'Task 5');

        expect(trackedItem).toMatchObject({ type: 'checkbox', checked: true });

        const more = items[4];
        expect(more.submenu?.some((item) => item.label === 'Task 5')).toBe(false);
    });

    it('does not add a "More" entry for a project with 3 or fewer tasks', async () => {
        getSnapshot.mockReturnValue(snapshot());
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                workspaceTask({ id: 1, title: 'Task 1' }),
                workspaceTask({ id: 2, title: 'Task 2' }),
                workspaceTask({ id: 3, title: 'Task 3' })
            ]
        });

        await openTrayMenu();

        expect(taskListItems().some((item) => item.label?.startsWith('More'))).toBe(false);
    });

    it('shows a disabled placeholder and logs the error code when the task list fails to load', async () => {
        getSnapshot.mockReturnValue(snapshot());
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await openTrayMenu();

        expect(taskListItems()).toEqual([{ label: 'Unable to load tasks', enabled: false }]);
        expect(errorSpy).toHaveBeenCalledWith('[tray] task list failed', 'network_error');
        errorSpy.mockRestore();
    });
});
