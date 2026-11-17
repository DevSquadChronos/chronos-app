import { beforeEach, describe, expect, it, vi } from 'vitest';

const getTracking = vi.fn();
const getActiveOrganizationSlug = vi.fn();
const readSession = vi.fn();
const listRecentTaskRecords = vi.fn();
const loadTasks = vi.fn();
const start = vi.fn();

vi.mock('@/main/services/tracking', () => ({ getTracking: () => getTracking() }));
vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: () => getActiveOrganizationSlug()
}));
vi.mock('@/main/services/storage', () => ({ readSession: () => readSession() }));
vi.mock('@/main/services/recent-tracked-tasks', () => ({
    listRecentTaskRecords: () => listRecentTaskRecords()
}));

function task(id: number, title = `Task ${id}`) {
    return { id, title, project: { id: 1, name: 'Mobile App' } };
}

async function load() {
    const module = await import('@/main/services/track-reminder/start');

    module.configureTrackReminderStart({
        loadTasks: (slug) => loadTasks(slug),
        start: (input, userId) => start(input, userId)
    });

    return module;
}

describe('startFromTrackReminder', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const fn of [
            getTracking,
            getActiveOrganizationSlug,
            readSession,
            listRecentTaskRecords,
            loadTasks,
            start
        ]) {
            fn.mockReset();
        }

        getTracking.mockReturnValue(null);
        getActiveOrganizationSlug.mockReturnValue('atlas');
        readSession.mockReturnValue({ token: 't', userId: 'member-1' });
        listRecentTaskRecords.mockReturnValue([
            { taskId: 9, lastTrackedAt: '2026-06-10T10:00:00Z' },
            { taskId: 7, lastTrackedAt: '2026-06-09T10:00:00Z' }
        ]);
        loadTasks.mockResolvedValue({ ok: true, value: [task(7, 'Older'), task(9, 'Newest')] });
        start.mockReturnValue({ ok: true, tracking: {} });
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('starts the most recent task that is in the organization', async () => {
        const { startFromTrackReminder } = await load();

        await expect(startFromTrackReminder()).resolves.toBe('started');
        expect(loadTasks).toHaveBeenCalledWith('atlas');
        expect(start).toHaveBeenCalledWith(
            {
                organizationSlug: 'atlas',
                taskId: 9,
                taskTitle: 'Newest',
                projectName: 'Mobile App'
            },
            'member-1'
        );
    });

    it('skips a recent task the organization no longer lists', async () => {
        loadTasks.mockResolvedValue({ ok: true, value: [task(7, 'Older')] });
        const { startFromTrackReminder } = await load();

        await expect(startFromTrackReminder()).resolves.toBe('started');
        expect(start).toHaveBeenCalledWith(expect.objectContaining({ taskId: 7 }), 'member-1');
    });

    it('does nothing when a session already exists', async () => {
        getTracking.mockReturnValue({ clientSessionId: 's' });
        const { startFromTrackReminder } = await load();

        await expect(startFromTrackReminder()).resolves.toBe('busy');
        expect(loadTasks).not.toHaveBeenCalled();
        expect(start).not.toHaveBeenCalled();
    });

    it('does nothing when a session appears while the tasks load', async () => {
        loadTasks.mockImplementation(async () => {
            getTracking.mockReturnValue({ clientSessionId: 's' });

            return { ok: true, value: [task(9)] };
        });
        const { startFromTrackReminder } = await load();

        await expect(startFromTrackReminder()).resolves.toBe('busy');
        expect(start).not.toHaveBeenCalled();
    });

    it.each([
        ['no active organization', () => getActiveOrganizationSlug.mockReturnValue(null)],
        ['not signed in', () => readSession.mockReturnValue(null)],
        ['no recent task', () => listRecentTaskRecords.mockReturnValue([])],
        [
            'task list failed',
            () => loadTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } })
        ],
        ['recent task gone', () => loadTasks.mockResolvedValue({ ok: true, value: [task(1)] })],
        ['start refused', () => start.mockReturnValue({ ok: false, error: { code: 'x' } })],
        ['loader throws', () => loadTasks.mockRejectedValue(new Error('boom'))],
        [
            'organization changed while loading',
            () =>
                loadTasks.mockImplementation(async () => {
                    getActiveOrganizationSlug.mockReturnValue('other');

                    return { ok: true, value: [task(9)] };
                })
        ]
    ])('falls back: %s', async (_name, arrange) => {
        arrange();
        const { startFromTrackReminder } = await load();

        await expect(startFromTrackReminder()).resolves.toBe('fallback');

        if (_name !== 'start refused') expect(start).not.toHaveBeenCalled();
    });

    it.each([
        ['signed out', null],
        ['switched account', { token: 't2', userId: 'member-2' }]
    ])(
        'cancels without fallback when the session changes while loading: %s',
        async (_name, next) => {
            loadTasks.mockImplementation(async () => {
                readSession.mockReturnValue(next);

                return { ok: true, value: [task(9)] };
            });
            const { startFromTrackReminder } = await load();

            await expect(startFromTrackReminder()).resolves.toBe('cancelled');
            expect(start).not.toHaveBeenCalled();
        }
    );

    it('falls back when nothing was configured', async () => {
        const { startFromTrackReminder } = await import('@/main/services/track-reminder/start');

        await expect(startFromTrackReminder()).resolves.toBe('fallback');
    });

    it('shares one start between overlapping calls', async () => {
        const { startFromTrackReminder } = await load();
        const first = startFromTrackReminder();
        const second = startFromTrackReminder();

        expect(second).toBe(first);
        await first;
        expect(start).toHaveBeenCalledTimes(1);
    });
});
