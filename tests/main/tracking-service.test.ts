import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHECKPOINT_DIR = '/tmp/dtt-app-test';
const CHECKPOINT_PATH = join(CHECKPOINT_DIR, 'tracking.json');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue('/tmp/dtt-app-test') }
}));

const START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

async function loadService() {
    vi.resetModules();
    return import('@/main/services/tracking');
}

function expectOk<T>(result: { ok: boolean } & Record<string, unknown>): T {
    expect(result.ok).toBe(true);
    return (result as unknown as { value: T }).value;
}

describe('tracking service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        mkdirSync(CHECKPOINT_DIR, { recursive: true });
        rmSync(CHECKPOINT_PATH, { force: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        rmSync(CHECKPOINT_PATH, { force: true });
    });

    describe('start', () => {
        it('opens a session against the picked task', async () => {
            const service = await loadService();

            const session = expectOk<Record<string, unknown>>(
                service.startTracking(START, 'member-1')
            );

            expect(session.organizationSlug).toBe('atlas-labs');
            expect(session.taskId).toBe(501);
            expect(session.taskTitle).toBe('Offline sync');
            expect(session.projectName).toBe('Mobile App');
            expect(session.status).toBe('running');
            expect(session.startedAt).toBe('2026-09-04T13:00:00.000Z');
            expect(session.accumulatedMs).toBe(0);
            expect(session.syncState).toBe('pending');
            expect(session.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }
            ]);
        });

        it('identifies the session with a UUID the renderer never chose', async () => {
            const service = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            expect(session.clientSessionId).toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
            );
        });

        it('refuses to open a second session while one is running', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            const second = service.startTracking({ ...START, taskId: 502 }, 'member-1');

            expect(second).toEqual({ ok: false, error: { code: 'already_tracking' } });
            expect(service.getTracking()?.taskId).toBe(501);
        });

        it('refuses to open a second session while one is paused', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            service.pauseTracking();

            expect(service.startTracking(START, 'member-1')).toEqual({
                ok: false,
                error: { code: 'already_tracking' }
            });
        });
    });

    describe('elapsed accounting', () => {
        it('accumulates the running time when the session pauses', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(90_000);

            const session = expectOk<{ accumulatedMs: number }>(service.pauseTracking());

            expect(session.accumulatedMs).toBe(90_000);
        });

        it('does not lose time when the wall clock jumps backwards mid-session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const jumped = new Date('2026-09-04T12:30:00.000Z').getTime();
            const dateNow = vi.spyOn(Date, 'now').mockReturnValue(jumped);

            const session = expectOk<{ accumulatedMs: number }>(service.pauseTracking());

            expect(session.accumulatedMs).toBe(60_000);

            dateNow.mockRestore();
        });
    });

    describe('pause and resume', () => {
        it('stops accumulating without ending the session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const paused = expectOk<Record<string, unknown>>(service.pauseTracking());

            expect(paused.status).toBe('paused');
            expect(paused.accumulatedMs).toBe(60_000);
            expect(paused.runningSince).toBeNull();
            expect(paused.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
            ]);
        });

        it('does not accumulate while paused', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            vi.advanceTimersByTime(600_000);

            expect(service.getTracking()?.accumulatedMs).toBe(60_000);
        });

        it('continues the same session under the same task', async () => {
            const service = await loadService();

            const started = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            vi.advanceTimersByTime(600_000);

            const resumed = expectOk<Record<string, unknown>>(service.resumeTracking());

            expect(resumed.clientSessionId).toBe(started.clientSessionId);
            expect(resumed.taskId).toBe(501);
            expect(resumed.status).toBe('running');
            expect(resumed.accumulatedMs).toBe(60_000);
            expect(resumed.periods).toHaveLength(2);
        });

        it('stays one session across several pause and resume cycles', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            for (let cycle = 0; cycle < 3; cycle += 1) {
                vi.advanceTimersByTime(60_000);
                service.pauseTracking();
                vi.advanceTimersByTime(300_000);
                service.resumeTracking();
            }

            vi.advanceTimersByTime(60_000);
            const session = expectOk<Record<string, unknown>>(service.pauseTracking());

            expect(session.accumulatedMs).toBe(240_000);
            expect(session.periods).toHaveLength(4);
        });

        it('refuses to pause a paused session, leaving it untouched', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();

            expect(service.pauseTracking()).toEqual({
                ok: false,
                error: { code: 'not_running' }
            });
            expect(service.getTracking()?.accumulatedMs).toBe(60_000);
            expect(service.getTracking()?.periods).toHaveLength(1);
        });

        it('refuses to resume a running session, leaving it untouched', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(service.resumeTracking()).toEqual({
                ok: false,
                error: { code: 'not_paused' }
            });
            expect(service.getTracking()?.periods).toHaveLength(1);
        });
    });

    describe('guards while idle', () => {
        it.each(['pauseTracking', 'resumeTracking'] as const)(
            '%s reports there is nothing to act on',
            async (command) => {
                const service = await loadService();

                expect(service[command]()).toEqual({
                    ok: false,
                    error: { code: 'not_tracking' }
                });
            }
        );
    });

    describe('pause and resume at a past instant', () => {
        it('closes the open period where the member stopped, not where the pause happened', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(600_000);

            const session = expectOk<Record<string, unknown>>(
                service.pauseTracking({
                    iso: '2026-09-04T13:05:00.000Z',
                    mono: performance.now() - 300_000
                })
            );

            expect(session.accumulatedMs).toBe(300_000);
            expect(session.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:05:00.000Z' }
            ]);
        });

        it('reopens the clock at the instant given, so a kept stretch counts in full', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(600_000);

            const at = {
                iso: '2026-09-04T13:05:00.000Z',
                mono: performance.now() - 300_000
            };

            service.pauseTracking(at);

            const resumed = expectOk<Record<string, unknown>>(service.resumeTracking(at));

            expect(resumed.runningSince).toBe(Date.parse('2026-09-04T13:05:00.000Z'));
            expect(resumed.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:05:00.000Z' },
                { startedAt: '2026-09-04T13:05:00.000Z', endedAt: null }
            ]);

            const paused = expectOk<{ accumulatedMs: number }>(service.pauseTracking());

            expect(paused.accumulatedMs).toBe(600_000);
        });

        it('clamps an instant that predates the open period instead of losing time', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const session = expectOk<Record<string, unknown>>(
                service.pauseTracking({
                    iso: '2026-09-04T12:00:00.000Z',
                    mono: performance.now() - 3_660_000
                })
            );

            expect(session.accumulatedMs).toBe(0);
            expect(session.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:00.000Z' }
            ]);
        });

        it('clamps a resume that predates the period it follows', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();

            const resumed = expectOk<{ runningSince: number; periods: unknown[] }>(
                service.resumeTracking({
                    iso: '2026-09-04T12:30:00.000Z',
                    mono: performance.now() - 1_800_000
                })
            );

            expect(resumed.runningSince).toBe(Date.parse('2026-09-04T13:01:00.000Z'));
            expect(resumed.periods.at(-1)).toEqual({
                startedAt: '2026-09-04T13:01:00.000Z',
                endedAt: null
            });
        });
    });

    describe('switch', () => {
        const SWITCH_TO = {
            organizationSlug: 'atlas-labs',
            taskId: 502,
            taskTitle: 'Retry queue',
            projectName: 'Mobile App'
        };

        type Period = { startedAt: string; endedAt: string | null };
        type Session = {
            clientSessionId: string;
            taskId: number;
            taskTitle: string;
            projectName: string;
            organizationSlug: string;
            status: string;
            startedAt: string;
            accumulatedMs: number;
            runningSince: number | null;
            periods: Period[];
            syncState: string;
            timeEntryId: number | null;
        };
        type Switched = { closed: Session | null; opened: Session };

        it('closes the running session and opens the new one on one shared instant', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(30_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            const boundary = '2026-09-04T13:00:30.000Z';

            expect(closed?.periods.at(-1)?.endedAt).toBe(boundary);
            expect(opened.startedAt).toBe(boundary);
            expect(opened.periods).toEqual([{ startedAt: boundary, endedAt: null }]);
        });

        it('keeps the closed session time and starts the opened one from zero', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(45_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            expect(closed?.accumulatedMs).toBe(45_000);
            expect(closed?.status).toBe('paused');
            expect(closed?.runningSince).toBeNull();
            expect(opened.accumulatedMs).toBe(0);
            expect(opened.status).toBe('running');
            expect(opened.taskId).toBe(502);
            expect(opened.clientSessionId).not.toBe(closed?.clientSessionId);
            expect(service.getTracking()?.clientSessionId).toBe(opened.clientSessionId);
        });

        it('leaves the session untouched when the tracked task is picked again', async () => {
            const service = await loadService();

            const before = expectOk<Session>(service.startTracking(START, 'member-1'));
            vi.advanceTimersByTime(10_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(START, 'member-1')
            );

            expect(closed).toBeNull();
            expect(opened.clientSessionId).toBe(before.clientSessionId);
            expect(opened.status).toBe('running');
            expect(opened.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }
            ]);
        });

        it('treats the same task id in another organization as a different task', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking({ ...START, organizationSlug: 'counting-works' }, 'member-1')
            );

            expect(closed).not.toBeNull();
            expect(opened.organizationSlug).toBe('counting-works');
        });

        it('opens the new session running when the switch comes from paused', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);
            service.pauseTracking();
            vi.advanceTimersByTime(60_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            const boundary = '2026-09-04T13:01:20.000Z';

            expect(opened.status).toBe('running');
            expect(opened.startedAt).toBe(boundary);
            expect(opened.periods).toEqual([{ startedAt: boundary, endedAt: null }]);
            expect(closed?.status).toBe('paused');
            expect(closed?.periods.at(-1)?.endedAt).toBe('2026-09-04T13:00:20.000Z');
        });

        it('leaves the paused stretch out of both sessions', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);
            service.pauseTracking();
            vi.advanceTimersByTime(60_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            expect(closed?.accumulatedMs).toBe(20_000);
            expect(closed?.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:20.000Z' }
            ]);
            expect(opened.accumulatedMs).toBe(0);
        });

        it('opens the new session without a time entry and drops the closed one', async () => {
            const service = await loadService();

            const before = expectOk<Session>(service.startTracking(START, 'member-1'));
            service.setTimeEntryId(before.clientSessionId, 4210);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            expect(closed?.timeEntryId).toBeNull();
            expect(opened.timeEntryId).toBeNull();
            expect(service.getTracking()?.timeEntryId).toBeNull();
        });

        it('checkpoints the opened session and forgets the closed one', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            const checkpoint = JSON.parse(readFileSync(CHECKPOINT_PATH, 'utf8'));

            expect(checkpoint.clientSessionId).toBe(opened.clientSessionId);
            expect(checkpoint.clientSessionId).not.toBe(closed?.clientSessionId);
            expect(checkpoint.taskId).toBe(502);
            expect(checkpoint.accumulatedMs).toBe(0);
        });

        it('restores only the opened session on the next launch', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);

            const { opened } = expectOk<Switched>(first.switchTracking(SWITCH_TO, 'member-1'));

            vi.advanceTimersByTime(5_000);
            first.checkpointNow();

            const second = await loadService();
            const restored = second.restoreTracking('member-1');

            expect(restored?.clientSessionId).toBe(opened.clientSessionId);
            expect(restored?.taskId).toBe(502);
            expect(restored?.status).toBe('paused');
            expect(restored?.accumulatedMs).toBe(5_000);
        });

        it('refuses to switch when nothing is tracking', async () => {
            const service = await loadService();

            const result = service.switchTracking(SWITCH_TO, 'member-1');

            expect(result).toEqual({ ok: false, error: { code: 'not_tracking' } });
            expect(service.getTracking()).toBeNull();
        });
    });

    describe('sync state', () => {
        it('marks the open session as synced', async () => {
            const service = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            const updated = service.setSyncState(session.clientSessionId, 'synced');

            expect(updated?.syncState).toBe('synced');
            expect(service.getSnapshot()?.syncState).toBe('synced');
        });

        it('ignores a sync result addressed to another session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(
                service.setSyncState('0d6d7f8e-1a2b-4c3d-9e0f-112233445566', 'synced')
            ).toBeNull();
        });
    });

    describe('daily baseline', () => {
        it('attaches the seeded prior-today baseline to every snapshot, for tray and renderer alike', async () => {
            const service = await loadService();
            const dailyElapsed = await import('@/main/services/tracking/daily-elapsed');

            service.startTracking(START, 'member-1');

            const snapshot = service.getSnapshot();

            expect(snapshot?.dailyBaselineMs).toBe(0);
            expect(snapshot).not.toBeNull();

            dailyElapsed.seedDailyMs(
                [
                    {
                        id: START.taskId,
                        title: START.taskTitle,
                        project: { id: 7, name: START.projectName },
                        trackedSecondsToday: 900,
                        lastTrackedAt: null
                    }
                ],
                snapshot!
            );

            expect(service.getSnapshot()?.dailyBaselineMs).toBe(900_000);
        });
    });

    describe('time entry', () => {
        it('opens a session with no time entry, since only the server knows it', async () => {
            const service = await loadService();

            const session = expectOk<{ timeEntryId: number | null }>(
                service.startTracking(START, 'member-1')
            );

            expect(session.timeEntryId).toBeNull();
        });

        it('binds the entry the server opened for the running period', async () => {
            const service = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            const updated = service.setTimeEntryId(session.clientSessionId, 4110);

            expect(updated?.timeEntryId).toBe(4110);
            expect(service.getTracking()?.timeEntryId).toBe(4110);
        });

        it('drops the entry when the period closes on pause', async () => {
            const service = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            service.setTimeEntryId(session.clientSessionId, 4110);
            vi.advanceTimersByTime(60_000);

            expect(
                expectOk<{ timeEntryId: number | null }>(service.pauseTracking()).timeEntryId
            ).toBeNull();
        });

        it('waits for the server before binding an entry to a resumed period', async () => {
            const service = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            service.setTimeEntryId(session.clientSessionId, 4110);
            service.pauseTracking();

            expect(
                expectOk<{ timeEntryId: number | null }>(service.resumeTracking()).timeEntryId
            ).toBeNull();
        });

        it('ignores an entry addressed to another session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(service.setTimeEntryId('0d6d7f8e-1a2b-4c3d-9e0f-112233445566', 4110)).toBeNull();
            expect(service.getTracking()?.timeEntryId).toBeNull();
        });

        it('never persists the entry, which belongs to the period that just closed', async () => {
            const first = await loadService();

            const session = expectOk<{ clientSessionId: string }>(
                first.startTracking(START, 'member-1')
            );
            first.setTimeEntryId(session.clientSessionId, 4110);
            first.checkpointNow();

            expect(JSON.parse(readFileSync(CHECKPOINT_PATH, 'utf8')).timeEntryId).toBeUndefined();

            const second = await loadService();

            expect(second.restoreTracking('member-1')?.timeEntryId).toBeNull();
        });
    });

    describe('checkpoint', () => {
        function readCheckpoint() {
            return JSON.parse(readFileSync(CHECKPOINT_PATH, 'utf8')) as Record<string, unknown>;
        }

        it('writes the open session to disk when it starts', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(existsSync(CHECKPOINT_PATH)).toBe(true);
            expect(readCheckpoint()).toMatchObject({
                organizationSlug: 'atlas-labs',
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App',
                startedAt: '2026-09-04T13:00:00.000Z'
            });
        });

        it('writes the checkpoint fields and nothing else', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(Object.keys(readCheckpoint()).sort()).toEqual([
                'accumulatedMs',
                'clientSessionId',
                'memberId',
                'organizationSlug',
                'periods',
                'projectName',
                'startedAt',
                'taskId',
                'taskTitle'
            ]);
        });

        it('never persists a running status the next launch would have to unwind', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            const checkpoint = readCheckpoint();

            expect(checkpoint.status).toBeUndefined();
            expect(checkpoint.runningSince).toBeUndefined();
            expect(checkpoint.runningSinceMono).toBeUndefined();
        });

        it('closes the open period at the checkpoint instant', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.checkpointNow();

            expect(readCheckpoint()).toMatchObject({
                accumulatedMs: 60_000,
                periods: [
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
                ]
            });
        });

        it('keeps the live session running after a checkpoint', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.checkpointNow();
            vi.advanceTimersByTime(60_000);

            const session = expectOk<{ accumulatedMs: number }>(service.pauseTracking());

            expect(session.accumulatedMs).toBe(120_000);
        });

        it('checkpoints on its own while the session runs', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(45_000);

            expect(readCheckpoint().accumulatedMs).toBe(45_000);
        });

        it('stops the periodic checkpoint once the session pauses', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            const afterPause = readFileSync(CHECKPOINT_PATH, 'utf8');

            vi.advanceTimersByTime(120_000);

            expect(readFileSync(CHECKPOINT_PATH, 'utf8')).toBe(afterPause);
        });
    });

    describe('restore', () => {
        it('reports nothing open when there is no checkpoint', async () => {
            const service = await loadService();

            expect(service.restoreTracking('member-1')).toBeNull();
            expect(service.getSnapshot()).toBeNull();
        });

        it('brings the session back paused, with the time it had accumulated', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            first.checkpointNow();

            const second = await loadService();
            const restored = second.restoreTracking('member-1');

            expect(restored?.status).toBe('paused');
            expect(restored?.runningSince).toBeNull();
            expect(restored?.taskId).toBe(501);
            expect(restored?.taskTitle).toBe('Offline sync');
            expect(restored?.accumulatedMs).toBe(60_000);
            expect(second.getSnapshot()?.status).toBe('paused');
        });

        it('does not count the period during which the app was closed', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            first.checkpointNow();

            vi.clearAllTimers();
            vi.advanceTimersByTime(3_600_000);

            const second = await loadService();
            second.restoreTracking('member-1');

            expect(second.getTracking()?.accumulatedMs).toBe(60_000);
        });

        it('keeps the same session identity across the restart', async () => {
            const first = await loadService();

            const started = expectOk<{ clientSessionId: string }>(
                first.startTracking(START, 'member-1')
            );
            first.checkpointNow();

            const second = await loadService();

            expect(second.restoreTracking('member-1')?.clientSessionId).toBe(
                started.clientSessionId
            );
        });

        it('resumes into the same session after a restore', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            first.checkpointNow();

            const second = await loadService();
            second.restoreTracking('member-1');
            second.resumeTracking();
            vi.advanceTimersByTime(60_000);

            const session = expectOk<{ accumulatedMs: number; periods: unknown[] }>(
                second.pauseTracking()
            );

            expect(session.accumulatedMs).toBe(120_000);
            expect(session.periods).toHaveLength(2);
        });

        it.each([
            ['a truncated file', '{"taskId":'],
            ['an empty file', ''],
            ['a JSON value that is not an object', '"nope"'],
            ['a checkpoint missing its task', '{"organizationSlug":"atlas-labs"}'],
            [
                'a checkpoint with a hostile task id',
                '{"organizationSlug":"atlas-labs","taskId":"../../etc"}'
            ]
        ])('treats %s as nothing open, and deletes it', async (_label, contents) => {
            writeFileSync(CHECKPOINT_PATH, contents);

            const service = await loadService();

            expect(service.restoreTracking('member-1')).toBeNull();
            expect(existsSync(CHECKPOINT_PATH)).toBe(false);
        });

        it('refuses to parse an oversized checkpoint', async () => {
            writeFileSync(CHECKPOINT_PATH, JSON.stringify({ padding: 'a'.repeat(200_000) }));

            const service = await loadService();

            expect(service.restoreTracking('member-1')).toBeNull();
        });
    });

    describe('member scoping', () => {
        it('stamps the session with the member it belongs to', async () => {
            const service = await loadService();

            const session = expectOk<{ memberId: string }>(
                service.startTracking(START, 'member-1')
            );

            expect(session.memberId).toBe('member-1');
        });

        it('refuses to restore a checkpoint belonging to another member', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            first.checkpointNow();

            const second = await loadService();

            expect(second.restoreTracking('member-2')).toBeNull();
            expect(second.getSnapshot()).toBeNull();
        });

        it('keeps another member checkpoint on disk rather than destroying it', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            first.checkpointNow();

            const second = await loadService();
            second.restoreTracking('member-2');

            expect(existsSync(CHECKPOINT_PATH)).toBe(true);

            const third = await loadService();

            expect(third.restoreTracking('member-1')?.memberId).toBe('member-1');
        });
    });

    describe('abandon', () => {
        it('drops the session but preserves the accumulated time on disk', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const abandoned = service.abandonTracking();

            expect(abandoned?.accumulatedMs).toBe(0);
            expect(service.getTracking()).toBeNull();
            expect(existsSync(CHECKPOINT_PATH)).toBe(true);
            expect(JSON.parse(readFileSync(CHECKPOINT_PATH, 'utf8')).accumulatedMs).toBe(60_000);
        });

        it('gives the session back on the next launch of the same member', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            first.abandonTracking();

            vi.clearAllTimers();

            const second = await loadService();
            const restored = second.restoreTracking('member-1');

            expect(restored?.accumulatedMs).toBe(60_000);
            expect(restored?.status).toBe('paused');
        });

        it('stops checkpointing once abandoned', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            service.abandonTracking();
            const afterAbandon = readFileSync(CHECKPOINT_PATH, 'utf8');

            vi.advanceTimersByTime(120_000);

            expect(readFileSync(CHECKPOINT_PATH, 'utf8')).toBe(afterAbandon);
        });

        it('reports nothing to abandon when idle', async () => {
            const service = await loadService();

            expect(service.abandonTracking()).toBeNull();
        });
    });
});
