import { vi } from 'vitest';

export const NOW = new Date(2026, 9, 5, 10, 0, 0).getTime();

export const localIso = (...parts) => new Date(...parts).toISOString();

export function makeSession(overrides = {}) {
    return {
        taskId: 2,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        durationMs: 32_000,
        runningSince: null,
        dailyBaselineMs: 300_000,
        ...overrides
    };
}

export function makeRow(overrides = {}) {
    return {
        id: 1,
        title: 'Retry queue',
        projectName: 'Mobile App',
        todayMs: 0,
        lastTrackedAt: null,
        active: false,
        ...overrides
    };
}

export const TASKS = [
    { id: 1, title: 'Retry queue', projectName: 'Mobile App' },
    { id: 2, title: 'Offline sync', projectName: 'Mobile App' },
    { id: 3, title: 'Push tokens', projectName: 'Web Console' },
    { id: 4, title: 'Crash logs', projectName: 'Mobile App' },
    { id: 6, title: 'Offline sync', projectName: 'Web Console' }
];

export function makeState(overrides = {}) {
    return {
        signedIn: true,
        status: 'paused',
        organizationSlug: 'atlas',
        session: makeSession(),
        lastTask: { id: 2, title: 'Offline sync', projectName: 'Mobile App' },
        workedTodayMs: 4_000_000,
        tasksUnavailable: false,
        today: [
            makeRow({
                id: 2,
                title: 'Offline sync',
                todayMs: 300_000,
                lastTrackedAt: localIso(2026, 9, 5, 9, 0),
                active: true
            }),
            makeRow({ id: 1, title: 'Retry queue', todayMs: 4_440_000 })
        ],
        recent: [
            makeRow({
                id: 3,
                title: 'Push tokens',
                projectName: 'Web Console',
                lastTrackedAt: localIso(2026, 9, 4, 15, 0)
            }),
            makeRow({ id: 4, title: 'Crash logs', lastTrackedAt: localIso(2026, 9, 1, 15, 0) })
        ],
        tasks: TASKS,
        ...overrides
    };
}

export function runningState(overrides = {}) {
    return makeState({
        status: 'running',
        session: makeSession({ runningSince: Date.now() - 1_000 }),
        ...overrides
    });
}

export function stoppedState(overrides = {}) {
    return makeState({
        status: 'idle',
        session: null,
        workedTodayMs: 0,
        today: [],
        ...overrides
    });
}

export function makeActions() {
    return {
        pick: vi.fn(),
        primary: vi.fn(),
        stop: vi.fn(),
        editTime: vi.fn(),
        openWindow: vi.fn(),
        signOut: vi.fn(),
        quit: vi.fn(),
        dismiss: vi.fn()
    };
}

export function mockTrayApi(state = makeState()) {
    const pushes = { state: null, shown: null };
    const ok = () => vi.fn().mockResolvedValue({ ok: true, tracking: null });
    const api = {
        tray: {
            getMenuState: vi.fn().mockResolvedValue(state),
            onMenuState: vi.fn((callback) => {
                pushes.state = callback;

                return () => {};
            }),
            onShown: vi.fn((callback) => {
                pushes.shown = callback;

                return () => {};
            }),
            signOut: vi.fn().mockResolvedValue(undefined),
            quit: vi.fn().mockResolvedValue(undefined),
            setHeight: vi.fn().mockResolvedValue(undefined),
            openWindow: vi.fn().mockResolvedValue(undefined),
            dismiss: vi.fn().mockResolvedValue(undefined)
        },
        tracking: {
            start: ok(),
            pause: ok(),
            resume: ok(),
            stop: ok(),
            switchTask: ok()
        },
        webApp: {
            openTimeEdit: vi.fn().mockResolvedValue({ ok: true })
        }
    };

    window.api = api;

    return { api, pushes };
}
