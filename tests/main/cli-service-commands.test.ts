import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';

const mocks = vi.hoisted(() => ({
    activeOrganization: vi.fn(),
    isKnownOrganization: vi.fn(),
    listOrganizationTasks: vi.fn(),
    readTimeReport: vi.fn(),
    readTimeSummary: vi.fn(),
    readTimeEntries: vi.fn(),
    createTimeEntry: vi.fn(),
    updateTimeEntry: vi.fn(),
    getTracking: vi.fn(),
    getSnapshot: vi.fn(),
    validateSession: vi.fn()
}));

vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: mocks.activeOrganization
}));
vi.mock('@/main/services/workspace', () => ({
    isKnownOrganization: mocks.isKnownOrganization,
    listOrganizationTasks: mocks.listOrganizationTasks
}));
vi.mock('@/main/services/time-summary', () => ({
    readTimeReport: mocks.readTimeReport,
    readTimeSummary: mocks.readTimeSummary
}));
vi.mock('@/main/services/time-entries', () => ({
    readTimeEntries: mocks.readTimeEntries,
    createTimeEntry: mocks.createTimeEntry,
    updateTimeEntry: mocks.updateTimeEntry
}));
vi.mock('@/main/services/tracking', () => ({
    getTracking: mocks.getTracking,
    getSnapshot: mocks.getSnapshot
}));
vi.mock('@/main/services/auth', () => ({ validateSession: mocks.validateSession }));

const { createCliCommandHandler, matchTasks } = await import('@/main/services/cli/commands');

const PROFILE_ZONE = 'Asia/Kolkata';
const TIMEOUT = 20_000;

function task(
    id: number,
    title: string,
    projectId = 7,
    jiraKey: string | null = null
): WorkspaceTask {
    return {
        id,
        title,
        jiraKey,
        project: { id: projectId, name: 'Chronos' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        trackedSecondsAllTime: 0,
        timebox: null
    };
}

const TASKS = [
    task(42, 'Fix login'),
    task(43, 'Fix login page'),
    task(44, 'Write docs', 8, 'DTT-255')
];
const SNAPSHOT = { sessionId: 's', task: { id: 42, title: 'Fix login', projectName: 'Chronos' } };

const deps = {
    withSession: vi.fn((read: (token: string) => Promise<unknown>) => read('token-123')),
    startTrackedTask: vi.fn(),
    switchTrackedTask: vi.fn(),
    stopTrackedSession: vi.fn(),
    pauseTrackedSession: vi.fn(),
    resumeTrackedSession: vi.fn(),
    localEntriesToday: vi.fn(),
    notifyTimeDataChanged: vi.fn(),
    isSignedIn: vi.fn(),
    sessionUserId: vi.fn(),
    canTrack: vi.fn()
};

const handler = () => createCliCommandHandler(deps as never);

const ENTRY = {
    id: 4821,
    startedAt: '2026-11-09T03:30:37.000Z',
    endedAt: '2026-11-09T06:45:52.000Z',
    trackedSeconds: 11715,
    project: { id: 7, name: 'Chronos' },
    task: { id: 42, title: 'Fix login' },
    clientSessionId: null,
    version: '2026-11-09T06:46:00.000Z'
};

const KOLKATA_DAY = { from: '2026-11-08T18:30:00.000Z', to: '2026-11-09T18:30:00.000Z' };

describe('cli commands', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        deps.withSession.mockImplementation((read) => read('token-123'));
        deps.isSignedIn.mockReturnValue(true);
        deps.sessionUserId.mockReturnValue('1');
        deps.canTrack.mockReturnValue(true);
        deps.localEntriesToday.mockReturnValue([]);
        deps.startTrackedTask.mockReturnValue({ ok: true, tracking: SNAPSHOT });
        deps.switchTrackedTask.mockReturnValue({ ok: true, tracking: SNAPSHOT });
        deps.resumeTrackedSession.mockReturnValue({ ok: true, tracking: SNAPSHOT });
        deps.pauseTrackedSession.mockReturnValue({ ok: true, tracking: SNAPSHOT });
        deps.stopTrackedSession.mockReturnValue({ ok: true, tracking: null });
        mocks.activeOrganization.mockReturnValue('atlas-labs');
        mocks.isKnownOrganization.mockReturnValue(true);
        mocks.listOrganizationTasks.mockResolvedValue({ ok: true, value: TASKS });
        mocks.getTracking.mockReturnValue(null);
        mocks.getSnapshot.mockReturnValue(null);
        mocks.readTimeSummary.mockResolvedValue({ ok: true, value: { todaySeconds: 3600 } });
        mocks.readTimeReport.mockResolvedValue({ ok: true, value: { summary: {}, activity: {} } });
        mocks.readTimeEntries.mockResolvedValue({ ok: true, value: [] });
        mocks.createTimeEntry.mockResolvedValue({ ok: true, value: { id: 9001 } });
        mocks.updateTimeEntry.mockResolvedValue({ ok: true, value: { id: 4821 } });
        mocks.validateSession.mockResolvedValue({
            ok: true,
            value: { id: 1, email: 'dev@devsquad.com', timezone: PROFILE_ZONE }
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('task matching', () => {
        it('matches by id, # id, Jira key, exact title, then partial title', () => {
            expect(matchTasks(TASKS, '44').map((t) => t.id)).toEqual([44]);
            expect(matchTasks(TASKS, '#44').map((t) => t.id)).toEqual([44]);
            expect(matchTasks(TASKS, 'dtt-255').map((t) => t.id)).toEqual([44]);
            expect(matchTasks(TASKS, 'fix login').map((t) => t.id)).toEqual([42]);
            expect(matchTasks(TASKS, 'login').map((t) => t.id)).toEqual([42, 43]);
        });

        it('prefers an exact Jira key over titles that contain it', () => {
            const tasks = [
                task(50, 'Follow-up for DTT-25 and DTT-250'),
                task(51, 'Login', 7, 'DTT-25')
            ];

            expect(matchTasks(tasks, 'DTT-25').map((t) => t.id)).toEqual([51]);
        });
    });

    describe('guards', () => {
        it('rejects anything that is not a known command', async () => {
            await expect(handler()({ command: 'rm -rf' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'bad_request' }
            });
            await expect(
                handler()({ command: 'entries', date: '2026-02-31' })
            ).resolves.toMatchObject({
                ok: false,
                error: { code: 'bad_request' }
            });
        });

        it('says signed out before anything else', async () => {
            deps.isSignedIn.mockReturnValue(false);
            mocks.activeOrganization.mockReturnValue(null);

            for (const command of ['status', 'stop', 'hours']) {
                await expect(handler()({ command })).resolves.toMatchObject({
                    ok: false,
                    error: { code: 'signed_out' }
                });
            }
            expect(deps.stopTrackedSession).not.toHaveBeenCalled();
        });

        it('refuses organizations the app does not know', async () => {
            mocks.isKnownOrganization.mockReturnValue(false);

            await expect(
                handler()({ command: 'status', organization: 'someone-else' })
            ).resolves.toMatchObject({
                ok: false,
                error: { code: 'forbidden' }
            });
        });

        it('needs an organization for organization data', async () => {
            mocks.activeOrganization.mockReturnValue(null);

            await expect(handler()({ command: 'hours' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'no_organization' }
            });
        });
    });

    describe('tracking', () => {
        it('starts through the same function as the app when nothing runs', async () => {
            const result = await handler()({ command: 'start', task: '42' });

            expect(deps.startTrackedTask).toHaveBeenCalledWith({
                organizationSlug: 'atlas-labs',
                taskId: 42,
                taskTitle: 'Fix login',
                projectName: 'Chronos'
            });
            expect(deps.switchTrackedTask).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: true, result: { kind: 'tracking', tracking: SNAPSHOT } });
        });

        it('switches when another task runs, so only one runs at a time', async () => {
            mocks.getTracking.mockReturnValue({
                taskId: 42,
                organizationSlug: 'atlas-labs',
                status: 'running'
            });

            await handler()({ command: 'start', task: 'Write docs' });

            expect(deps.switchTrackedTask).toHaveBeenCalledWith(
                expect.objectContaining({ taskId: 44 })
            );
            expect(deps.startTrackedTask).not.toHaveBeenCalled();
        });

        it('resumes the paused task when it is asked for again, and says so', async () => {
            mocks.getTracking.mockReturnValue({
                taskId: 42,
                organizationSlug: 'atlas-labs',
                status: 'paused'
            });

            await expect(handler()({ command: 'start', task: '42' })).resolves.toEqual({
                ok: true,
                result: { kind: 'tracking', tracking: SNAPSHOT, note: 'resumed' }
            });
            expect(deps.switchTrackedTask).not.toHaveBeenCalled();
        });

        it('leaves the running task alone and says it is already tracking', async () => {
            mocks.getTracking.mockReturnValue({
                taskId: 42,
                organizationSlug: 'atlas-labs',
                status: 'running'
            });
            mocks.getSnapshot.mockReturnValue(SNAPSHOT);

            await expect(handler()({ command: 'switch', task: '42' })).resolves.toEqual({
                ok: true,
                result: { kind: 'tracking', tracking: SNAPSHOT, note: 'already_tracking' }
            });
            expect(deps.switchTrackedTask).not.toHaveBeenCalled();
        });

        it('lists the candidates when a title is ambiguous and starts nothing', async () => {
            await expect(handler()({ command: 'switch', task: 'login' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'task_ambiguous', candidates: [{ id: 42 }, { id: 43 }] }
            });
            expect(deps.startTrackedTask).not.toHaveBeenCalled();
        });

        it('will not start without Screen Recording permission', async () => {
            deps.canTrack.mockReturnValue(false);

            await expect(handler()({ command: 'start', task: '42' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'screen_recording_required' }
            });
            expect(deps.startTrackedTask).not.toHaveBeenCalled();
        });

        it('starts offline from the last task list it saw', async () => {
            const handle = handler();

            await handle({ command: 'tasks' });
            mocks.listOrganizationTasks.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            await expect(handle({ command: 'start', task: '44' })).resolves.toMatchObject({
                ok: true
            });
            expect(deps.startTrackedTask).toHaveBeenCalledWith(
                expect.objectContaining({ taskId: 44 })
            );
        });

        it('stops, pauses and resumes with no organization loaded', async () => {
            mocks.activeOrganization.mockReturnValue(null);
            mocks.isKnownOrganization.mockReturnValue(false);

            await expect(handler()({ command: 'stop' })).resolves.toEqual({
                ok: true,
                result: { kind: 'tracking', tracking: null }
            });
            await handler()({ command: 'pause' });
            await handler()({ command: 'resume' });

            expect(deps.stopTrackedSession).toHaveBeenCalledTimes(1);
            expect(deps.pauseTrackedSession).toHaveBeenCalledTimes(1);
            expect(deps.resumeTrackedSession).toHaveBeenCalledTimes(1);
        });

        it('refuses to stop another organization timer when --org says otherwise', async () => {
            mocks.getTracking.mockReturnValue({
                taskId: 42,
                organizationSlug: 'atlas-labs',
                status: 'running'
            });

            await expect(
                handler()({ command: 'stop', organization: 'other-org' })
            ).resolves.toMatchObject({
                ok: false,
                error: { code: 'not_tracking' }
            });
            mocks.isKnownOrganization.mockReturnValue(false);
            await expect(
                handler()({ command: 'stop', organization: 'typo' })
            ).resolves.toMatchObject({
                ok: false,
                error: { code: 'forbidden' }
            });
            expect(deps.stopTrackedSession).not.toHaveBeenCalled();
        });

        it('maps "not tracking" from stop', async () => {
            deps.stopTrackedSession.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

            await expect(handler()({ command: 'stop' })).resolves.toEqual({
                ok: false,
                error: { code: 'not_tracking', message: 'No timer is running.' }
            });
        });
    });

    describe('status and hours', () => {
        it('shows today like the app: stored total plus the running timer, in the Mac timezone', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-09T20:00:00.000Z'));
            mocks.readTimeSummary.mockResolvedValue({ ok: true, value: { todaySeconds: 3600 } });
            mocks.getSnapshot.mockReturnValue({
                ...SNAPSHOT,
                organizationSlug: 'atlas-labs',
                durationMs: 600_000,
                runningSince: Date.parse('2026-11-09T19:50:00.000Z')
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: true,
                result: { status: { todaySeconds: 3600 - 600 + 600 + 600 } }
            });
            expect(mocks.readTimeSummary).toHaveBeenCalledWith('token-123', 'atlas-labs', TIMEOUT);
        });

        it('never counts a timer that seems to start in the future after a clock change', async () => {
            mocks.getSnapshot.mockReturnValue({
                ...SNAPSHOT,
                organizationSlug: 'atlas-labs',
                durationMs: 600_000,
                runningSince: Date.now() + 60_000
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: true,
                result: { status: { todaySeconds: 3600 } }
            });
        });

        it('does not add a timer that runs in another organization', async () => {
            mocks.getSnapshot.mockReturnValue({
                ...SNAPSHOT,
                organizationSlug: 'other-org',
                durationMs: 600_000,
                runningSince: Date.now()
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: true,
                result: { status: { todaySeconds: 3600 } }
            });
        });

        it('fails status when signed out instead of showing zero', async () => {
            mocks.readTimeSummary.mockResolvedValue({
                ok: false,
                error: { code: 'session_expired' }
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'signed_out' }
            });
        });

        it('keeps the running timer and marks the total offline or unavailable', async () => {
            mocks.getSnapshot.mockReturnValue(SNAPSHOT);
            mocks.readTimeSummary.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: true,
                result: { status: { tracking: SNAPSHOT, todaySeconds: null, offline: true } }
            });

            mocks.readTimeSummary.mockResolvedValue({
                ok: false,
                error: { code: 'unknown_error' }
            });

            await expect(handler()({ command: 'status' })).resolves.toMatchObject({
                ok: true,
                result: { status: { tracking: SNAPSHOT, todaySeconds: null, offline: false } }
            });
        });

        it('still shows the running timer when no organization is loaded', async () => {
            mocks.activeOrganization.mockReturnValue(null);
            mocks.getSnapshot.mockReturnValue(SNAPSHOT);

            await expect(handler()({ command: 'status' })).resolves.toEqual({
                ok: true,
                result: {
                    kind: 'status',
                    status: {
                        organization: null,
                        tracking: SNAPSHOT,
                        todaySeconds: null,
                        offline: false
                    }
                }
            });
        });

        it('reads hours like the app and adds the running timer to today only', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-09T20:00:00.000Z'));
            mocks.readTimeReport.mockResolvedValue({
                ok: true,
                value: {
                    summary: { todaySeconds: 3600, weekSeconds: 7200, monthSeconds: 9000 },
                    activity: {}
                }
            });
            mocks.getSnapshot.mockReturnValue({
                ...SNAPSHOT,
                organizationSlug: 'atlas-labs',
                durationMs: 0,
                runningSince: Date.parse('2026-11-09T19:30:00.000Z')
            });

            await expect(handler()({ command: 'hours' })).resolves.toMatchObject({
                ok: true,
                result: {
                    kind: 'hours',
                    hours: {
                        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                        summary: { todaySeconds: 5400, weekSeconds: 7200, monthSeconds: 9000 }
                    }
                }
            });
            expect(mocks.readTimeReport).toHaveBeenCalledWith('token-123', 'atlas-labs', TIMEOUT);
        });
    });

    describe('entries', () => {
        it('lists the profile day window', async () => {
            await expect(handler()({ command: 'entries', date: '2026-11-09' })).resolves.toEqual({
                ok: true,
                result: {
                    kind: 'entries',
                    entries: {
                        organization: 'atlas-labs',
                        date: '2026-11-09',
                        timezone: PROFILE_ZONE,
                        offline: false,
                        entries: []
                    }
                }
            });
            expect(mocks.readTimeEntries).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                KOLKATA_DAY,
                TIMEOUT
            );
        });

        it('clips local rows to the profile day and counts the running one up to now', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-09T10:00:00.000Z'));
            deps.localEntriesToday.mockReturnValue([
                {
                    id: -1,
                    startedAt: '2026-11-09T09:00:00.000Z',
                    endedAt: null,
                    trackedSeconds: 0,
                    project: { id: 7, name: 'Chronos' },
                    task: { id: 42, title: 'Fix login' },
                    clientSessionId: 'live'
                }
            ]);

            const result = await handler()({ command: 'entries' });

            expect(deps.localEntriesToday).toHaveBeenCalledWith('atlas-labs', KOLKATA_DAY);
            expect(result).toMatchObject({
                ok: true,
                result: { entries: { date: '2026-11-09', entries: [{ trackedSeconds: 3600 }] } }
            });
        });

        it('shows today offline with unsynced time, even when the profile cannot be read', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-09T10:00:00.000Z'));
            const handle = handler();

            await handle({ command: 'entries', date: '2026-11-08' });

            mocks.validateSession.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });
            mocks.readTimeEntries.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });
            deps.localEntriesToday.mockReturnValue([
                {
                    id: -1,
                    startedAt: '2026-11-09T04:00:00.000Z',
                    endedAt: '2026-11-09T05:00:00.000Z',
                    trackedSeconds: 3600,
                    project: { id: 7, name: 'Chronos' },
                    task: { id: 42, title: 'Fix login' },
                    clientSessionId: 'closed'
                }
            ]);

            await expect(handle({ command: 'entries' })).resolves.toMatchObject({
                ok: true,
                result: {
                    entries: {
                        date: '2026-11-09',
                        timezone: PROFILE_ZONE,
                        offline: true,
                        entries: [{ id: -1 }]
                    }
                }
            });
        });

        it('says offline instead of "no entries" for a past day', async () => {
            mocks.readTimeEntries.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            await expect(
                handler()({ command: 'entries', date: '2026-11-01' })
            ).resolves.toMatchObject({
                ok: false,
                error: { code: 'network_error' }
            });
        });

        it('falls back to the machine timezone only when the profile has none', async () => {
            mocks.validateSession.mockResolvedValue({ ok: true, value: { id: 1, email: 'x' } });

            await handler()({ command: 'entries', date: '2026-11-09' });

            expect(mocks.readTimeEntries).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                expect.not.objectContaining(KOLKATA_DAY),
                TIMEOUT
            );
        });

        it('uses the last known profile timezone when /me fails for any reason but sign-out', async () => {
            const handle = handler();

            await handle({ command: 'entries', date: '2026-11-09' });
            mocks.validateSession.mockResolvedValue({
                ok: false,
                error: { code: 'unknown_error' }
            });
            await handle({ command: 'entries', date: '2026-11-09' });

            expect(mocks.readTimeEntries).toHaveBeenLastCalledWith(
                'token-123',
                'atlas-labs',
                KOLKATA_DAY,
                TIMEOUT
            );
        });
    });

    describe('manual entries', () => {
        const ADD = {
            command: 'add',
            task: 'Write docs',
            date: '2026-11-09',
            from: '22:00',
            to: '23:00',
            reason: 'Forgot the timer',
            overwrite: false
        };

        it('adds in the profile timezone and refreshes the app like a live update', async () => {
            await expect(handler()(ADD)).resolves.toEqual({
                ok: true,
                result: { kind: 'entry', entry: { id: 9001 }, timezone: PROFILE_ZONE }
            });
            expect(mocks.createTimeEntry).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                {
                    date: '2026-11-09',
                    startedAt: '2026-11-09T16:30:00.000Z',
                    endedAt: '2026-11-09T17:30:00.000Z',
                    projectId: 8,
                    taskId: 44,
                    reason: 'Forgot the timer',
                    overwrite: false
                },
                TIMEOUT
            );
            expect(deps.notifyTimeDataChanged).toHaveBeenCalledWith('atlas-labs');
        });

        it('defaults the day to today in the profile timezone', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-09T20:00:00.000Z'));

            await handler()({ ...ADD, date: undefined, from: '09:00', to: '10:00' });

            expect(mocks.createTimeEntry).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                expect.objectContaining({
                    date: '2026-11-10',
                    startedAt: '2026-11-10T03:30:00.000Z'
                }),
                TIMEOUT
            );
        });

        it('accepts 24:00 as the end of the day', async () => {
            await handler()({ ...ADD, from: '23:00', to: '24:00' });

            expect(mocks.createTimeEntry).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                expect.objectContaining({ endedAt: KOLKATA_DAY.to }),
                TIMEOUT
            );
        });

        it('passes validation messages through without repeating the version field', async () => {
            mocks.createTimeEntry.mockResolvedValue({
                ok: false,
                error: {
                    code: 'validation_failed',
                    fields: { ended_at: 'An entry cannot end in the future.' }
                }
            });

            await expect(handler()(ADD)).resolves.toMatchObject({
                ok: false,
                error: {
                    code: 'validation_failed',
                    fields: { ended_at: 'An entry cannot end in the future.' }
                }
            });
            expect(deps.notifyTimeDataChanged).not.toHaveBeenCalled();
        });

        it('says the entry may have been saved when the write timed out or the line dropped', async () => {
            for (const code of ['timed_out', 'network_error']) {
                mocks.createTimeEntry.mockResolvedValue({ ok: false, error: { code } });

                await expect(handler()(ADD)).resolves.toMatchObject({
                    ok: false,
                    error: {
                        code: 'timed_out',
                        message:
                            'Chronos could not confirm the entry was saved. Run `chronos entries` before you try again.'
                    }
                });
            }
        });

        it('explains an older server and a refused edit', async () => {
            mocks.createTimeEntry.mockResolvedValue({ ok: false, error: { code: 'unsupported' } });

            await expect(handler()(ADD)).resolves.toMatchObject({
                ok: false,
                error: { code: 'unsupported' }
            });

            mocks.createTimeEntry.mockResolvedValue({ ok: false, error: { code: 'forbidden' } });

            await expect(handler()(ADD)).resolves.toMatchObject({
                ok: false,
                error: { code: 'forbidden', message: "You can't change this entry." }
            });
        });

        it('edits keeping the exact original instants and sending the version back', async () => {
            mocks.readTimeEntries.mockResolvedValue({ ok: true, value: [ENTRY] });

            await handler()({
                command: 'edit',
                entryId: 4821,
                date: '2026-11-09',
                task: 'Write docs',
                reason: 'Wrong task',
                overwrite: false
            });

            expect(mocks.readTimeEntries).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                KOLKATA_DAY,
                TIMEOUT
            );
            expect(mocks.updateTimeEntry).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                4821,
                {
                    date: '2026-11-09',
                    startedAt: ENTRY.startedAt,
                    endedAt: ENTRY.endedAt,
                    projectId: 8,
                    taskId: 44,
                    reason: 'Wrong task',
                    overwrite: false,
                    version: ENTRY.version
                },
                TIMEOUT
            );
        });

        it('explains a version conflict once', async () => {
            mocks.readTimeEntries.mockResolvedValue({ ok: true, value: [ENTRY] });
            mocks.updateTimeEntry.mockResolvedValue({
                ok: false,
                error: {
                    code: 'validation_failed',
                    fields: { version: 'This entry changed somewhere else.' }
                }
            });

            await expect(
                handler()({
                    command: 'edit',
                    entryId: 4821,
                    date: '2026-11-09',
                    to: '12:30',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toEqual({
                ok: false,
                error: {
                    code: 'validation_failed',
                    message:
                        'This entry changed somewhere else. Run `chronos entries` and try again.',
                    fields: {}
                }
            });
        });

        it('refuses to edit without a version instead of reporting a fake conflict', async () => {
            mocks.readTimeEntries.mockResolvedValue({
                ok: true,
                value: [{ ...ENTRY, version: undefined }]
            });

            await expect(
                handler()({
                    command: 'edit',
                    entryId: 4821,
                    date: '2026-11-09',
                    to: '12:30',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toMatchObject({ ok: false, error: { code: 'unsupported' } });
            expect(mocks.updateTimeEntry).not.toHaveBeenCalled();
        });

        it('explains an entry that ends after the day instead of sending it', async () => {
            mocks.readTimeEntries.mockResolvedValue({
                ok: true,
                value: [{ ...ENTRY, endedAt: '2026-11-09T19:00:00.000Z' }]
            });

            await expect(
                handler()({
                    command: 'edit',
                    entryId: 4821,
                    date: '2026-11-09',
                    task: '44',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toMatchObject({ ok: false, error: { code: 'validation_failed' } });
            expect(mocks.updateTimeEntry).not.toHaveBeenCalled();
        });

        it('cannot edit an entry that is not on that day or still running', async () => {
            mocks.readTimeEntries.mockResolvedValue({
                ok: true,
                value: [{ ...ENTRY, endedAt: null }]
            });

            await expect(
                handler()({
                    command: 'edit',
                    entryId: 4821,
                    date: '2026-11-09',
                    to: '12:00',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toMatchObject({ ok: false, error: { code: 'entry_not_found' } });
            await expect(
                handler()({
                    command: 'edit',
                    entryId: 1,
                    date: '2026-11-09',
                    to: '12:00',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toMatchObject({ ok: false, error: { code: 'entry_not_found' } });
            expect(mocks.updateTimeEntry).not.toHaveBeenCalled();
        });
    });

    describe('safety', () => {
        const ADD = {
            command: 'add',
            task: '42',
            date: '2026-11-09',
            from: '09:00',
            to: '10:00',
            reason: 'x',
            overwrite: false
        };

        it('saves nothing when the profile timezone cannot be loaded and none is known', async () => {
            mocks.validateSession.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            await expect(handler()(ADD)).resolves.toMatchObject({
                ok: false,
                error: {
                    message:
                        'Chronos could not load the timezone of your profile, so it saved nothing. Try again.'
                }
            });
            expect(mocks.createTimeEntry).not.toHaveBeenCalled();
        });

        it('uses the profile timezone it already knows when /me fails during a write', async () => {
            const handle = handler();

            await handle({ command: 'entries', date: '2026-11-09' });
            mocks.validateSession.mockResolvedValue({
                ok: false,
                error: { code: 'unknown_error' }
            });
            await handle(ADD);

            expect(mocks.createTimeEntry).toHaveBeenCalledWith(
                'token-123',
                'atlas-labs',
                expect.objectContaining({ startedAt: '2026-11-09T03:30:00.000Z' }),
                TIMEOUT
            );
        });

        it('forgets the timezone and task list of the previous member', async () => {
            const handle = handler();

            await handle({ command: 'tasks' });
            await handle({ command: 'entries', date: '2026-11-09' });

            deps.sessionUserId.mockReturnValue('2');
            mocks.validateSession.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });
            mocks.listOrganizationTasks.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            await expect(handle(ADD)).resolves.toMatchObject({ ok: false });
            await expect(handle({ command: 'start', task: '42' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'network_error' }
            });
            expect(mocks.createTimeEntry).not.toHaveBeenCalled();
            expect(deps.startTrackedTask).not.toHaveBeenCalled();
        });

        it('says when the organization is gone', async () => {
            mocks.createTimeEntry.mockResolvedValue({
                ok: false,
                error: { code: 'organization_missing' }
            });

            await expect(handler()(ADD)).resolves.toMatchObject({
                ok: false,
                error: {
                    code: 'forbidden',
                    message: 'That organization is no longer available. Open Chronos to refresh it.'
                }
            });
        });

        it('rechecks on the app side what the CLI checks', async () => {
            await expect(handler()({ ...ADD, from: '10:00', to: '09:00' })).resolves.toMatchObject({
                ok: false,
                error: { code: 'bad_request' }
            });
            await expect(
                handler()({
                    command: 'edit',
                    entryId: 1,
                    date: '2026-11-09',
                    reason: 'x',
                    overwrite: false
                })
            ).resolves.toMatchObject({ ok: false, error: { code: 'bad_request' } });
            expect(mocks.createTimeEntry).not.toHaveBeenCalled();
        });
    });

    it('gives every server call a timeout', async () => {
        mocks.readTimeEntries.mockResolvedValue({ ok: true, value: [ENTRY] });
        const handle = handler();

        await handle({ command: 'status' });
        await handle({ command: 'hours' });
        await handle({ command: 'tasks' });
        await handle({
            command: 'add',
            task: '42',
            date: '2026-11-09',
            from: '09:00',
            to: '10:00',
            reason: 'x',
            overwrite: false
        });
        await handle({
            command: 'edit',
            entryId: 4821,
            date: '2026-11-09',
            to: '12:00',
            reason: 'x',
            overwrite: false
        });

        expect(mocks.validateSession).toHaveBeenCalledWith('token-123', TIMEOUT);
        expect(mocks.readTimeSummary.mock.calls[0][2]).toBe(TIMEOUT);
        expect(mocks.readTimeReport.mock.calls[0][2]).toBe(TIMEOUT);
        expect(mocks.listOrganizationTasks).toHaveBeenCalledWith(
            'token-123',
            'atlas-labs',
            TIMEOUT
        );
        expect(mocks.readTimeEntries.mock.calls[0][3]).toBe(TIMEOUT);
        expect(mocks.createTimeEntry.mock.calls[0][3]).toBe(TIMEOUT);
        expect(mocks.updateTimeEntry.mock.calls[0][4]).toBe(TIMEOUT);
    });
});
