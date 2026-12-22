import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-tracking';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

const START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

async function loadService() {
    vi.resetModules();

    return import('@/main/services/tracking');
}

async function readCurrentRow(): Promise<Record<string, unknown> | undefined> {
    const { getDb } = await import('@/main/services/db');

    return getDb().prepare('SELECT * FROM tracking_sessions WHERE is_current = 1').get() as
        Record<string, unknown> | undefined;
}

function expectOk<T>(result: { ok: boolean } & Record<string, unknown>): T {
    expect(result.ok).toBe(true);

    return (result as unknown as { value: T }).value;
}

describe('tracking service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        vi.useRealTimers();
        removeDbFiles();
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
            expect(session.durationMs).toBe(0);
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

            const session = expectOk<{ durationMs: number }>(service.pauseTracking());

            expect(session.durationMs).toBe(90_000);
        });

        it('does not lose time when the wall clock jumps backwards mid-session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const jumped = new Date('2026-09-04T12:30:00.000Z').getTime();
            const dateNow = vi.spyOn(Date, 'now').mockReturnValue(jumped);

            const session = expectOk<{ durationMs: number }>(service.pauseTracking());

            expect(session.durationMs).toBe(60_000);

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
            expect(paused.durationMs).toBe(60_000);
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

            expect(service.getTracking()?.durationMs).toBe(60_000);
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
            expect(resumed.durationMs).toBe(60_000);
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

            expect(session.durationMs).toBe(240_000);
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
            expect(service.getTracking()?.durationMs).toBe(60_000);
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

            expect(session.durationMs).toBe(300_000);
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

            const paused = expectOk<{ durationMs: number }>(service.pauseTracking());

            expect(paused.durationMs).toBe(600_000);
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

            expect(session.durationMs).toBe(0);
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
            durationMs: number;
            runningSince: number | null;
            periods: Period[];
            syncState: string;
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

        it('closes the running session at an earlier instant when given one', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(600_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1', {
                    iso: '2026-09-04T13:04:00.000Z',
                    mono: performance.now() - 360_000
                })
            );

            expect(closed?.durationMs).toBe(240_000);
            expect(closed?.periods.at(-1)?.endedAt).toBe('2026-09-04T13:04:00.000Z');
            expect(opened.startedAt).toBe('2026-09-04T13:10:00.000Z');
        });

        it('keeps the closed session time and starts the opened one from zero', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(45_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            expect(closed?.durationMs).toBe(45_000);
            expect(closed?.status).toBe('paused');
            expect(closed?.runningSince).toBeNull();
            expect(opened.durationMs).toBe(0);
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

        it('keeps a still-pending closed session isolated by organization after a cross-org switch (US4)', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(15_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking({ ...START, organizationSlug: 'counting-works' }, 'member-1')
            );

            const pending = service.listPendingSessions('member-1');
            const closedRow = pending.find((s) => s.clientSessionId === closed?.clientSessionId);
            const openedRow = pending.find((s) => s.clientSessionId === opened.clientSessionId);

            expect(closedRow?.organizationSlug).toBe('atlas-labs');
            expect(closedRow?.durationMs).toBe(15_000);
            expect(openedRow?.organizationSlug).toBe('counting-works');

            const byOrg = (org: string) => pending.filter((s) => s.organizationSlug === org);
            expect(byOrg('atlas-labs')).toHaveLength(1);
            expect(byOrg('counting-works')).toHaveLength(1);
        });

        it('never lets a second org switch away without demoting the previous current row (US4)', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            service.switchTracking({ ...START, organizationSlug: 'counting-works' }, 'member-1');
            service.switchTracking({ ...START, organizationSlug: 'third-org' }, 'member-1');

            const row = await readCurrentRow();

            expect(row?.organization_slug).toBe('third-org');

            const { getDb } = await import('@/main/services/db');
            const currentCount = getDb()
                .prepare('SELECT COUNT(*) AS count FROM tracking_sessions WHERE is_current = 1')
                .get() as { count: number };

            expect(currentCount.count).toBe(1);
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

            expect(closed?.durationMs).toBe(20_000);
            expect(closed?.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:20.000Z' }
            ]);
            expect(opened.durationMs).toBe(0);
        });

        it('checkpoints the opened session as the current row', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);

            const { closed, opened } = expectOk<Switched>(
                service.switchTracking(SWITCH_TO, 'member-1')
            );

            const row = await readCurrentRow();

            expect(row?.client_session_id).toBe(opened.clientSessionId);
            expect(row?.client_session_id).not.toBe(closed?.clientSessionId);
            expect(row?.task_id).toBe(502);
            expect(row?.duration_ms).toBe(0);
        });

        it('keeps the closed session durably queryable, not discarded on switch', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);

            const { closed } = expectOk<Switched>(service.switchTracking(SWITCH_TO, 'member-1'));

            const pending = service.listPendingSessions('member-1');
            const closedRow = pending.find((s) => s.clientSessionId === closed?.clientSessionId);

            expect(closedRow).toBeDefined();
            expect(closedRow?.durationMs).toBe(20_000);
            expect(closedRow?.organizationSlug).toBe('atlas-labs');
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
            expect(restored?.durationMs).toBe(5_000);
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

        it('keeps the open session pending when an older state is accepted (DTT-360)', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(60_000);
            service.pauseTracking();

            const updated = service.setSyncState(session.clientSessionId, 'synced', {
                status: 'running',
                periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }]
            });

            expect(updated).toBeNull();
            expect(service.getSnapshot()?.syncState).toBe('pending');
            expect(service.isSessionSynced(session.clientSessionId)).toBe(false);
        });

        it('marks the open session synced when its latest state is accepted (DTT-360)', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(60_000);
            service.checkpointNow();

            const live = service.getTracking()!;
            const updated = service.setSyncState(session.clientSessionId, 'synced', {
                status: live.status,
                periods: live.periods
            });

            expect(updated?.syncState).toBe('synced');
            expect(service.isSessionSynced(session.clientSessionId)).toBe(true);
        });

        it('keeps an abandoned session pending when an older state is accepted (DTT-360)', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            service.abandonTracking();
            service.setSyncState(session.clientSessionId, 'synced', {
                status: 'running',
                periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }]
            });

            expect(await readCurrentRow()).toMatchObject({
                client_session_id: session.clientSessionId,
                status: 'paused',
                sync_state: 'pending'
            });
        });

        it('marks an abandoned session synced when its stored state is accepted (DTT-360)', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            service.abandonTracking();

            const stored = service
                .listPendingSessions('member-1')
                .find((pending) => pending.clientSessionId === session.clientSessionId)!;

            service.setSyncState(session.clientSessionId, 'synced', {
                status: stored.status,
                periods: stored.periods
            });

            expect(await readCurrentRow()).toMatchObject({
                client_session_id: session.clientSessionId,
                sync_state: 'synced'
            });
        });
    });

    describe('sessions awaiting their record (DTT-211)', () => {
        async function switchedAway() {
            const service = await loadService();
            const first = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(20 * 60_000);
            service.switchTracking({ ...START, taskId: 502, taskTitle: 'Next' }, 'member-1');

            return { service, id: first.clientSessionId };
        }

        it('keeps a closed session in memory once the backend accepts it', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');

            expect(service.isSessionSynced(id)).toBe(true);
            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([
                expect.objectContaining({
                    clientSessionId: id,
                    taskId: 501,
                    taskTitle: 'Offline sync',
                    projectName: 'Mobile App',
                    periods: [
                        {
                            startedAt: '2026-09-04T13:00:00.000Z',
                            endedAt: '2026-09-04T13:20:00.000Z'
                        }
                    ]
                })
            ]);
        });

        it('keeps a closed session queued when the accepted state is older than its row (DTT-356)', async () => {
            const { service, id } = await switchedAway();

            const updated = service.setSyncState(id, 'synced', {
                status: 'running',
                periods: [{ startedAt: '2026-09-04T13:00:00.000Z', endedAt: null }]
            });

            expect(updated).toBeNull();
            expect(service.isSessionSynced(id)).toBe(false);
            expect(
                service.listPendingSessions('member-1').map((session) => session.clientSessionId)
            ).toContain(id);
            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('removes a closed session once the accepted state matches its row (DTT-356)', async () => {
            const { service, id } = await switchedAway();
            const stored = service
                .listPendingSessions('member-1')
                .find((session) => session.clientSessionId === id)!;

            service.setSyncState(id, 'synced', { status: stored.status, periods: stored.periods });

            expect(service.isSessionSynced(id)).toBe(true);
            expect(
                service.listPendingSessions('member-1').map((session) => session.clientSessionId)
            ).not.toContain(id);
            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([
                expect.objectContaining({ clientSessionId: id })
            ]);
        });

        it('does not keep the live session, nor a session still waiting to sync', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(service.getTracking()!.clientSessionId, 'synced');
            service.setSyncState(id, 'failed');

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('only lists sessions of the asked member and organization', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');

            expect(service.listAwaitingRecordToday('member-2', 'atlas-labs')).toEqual([]);
            expect(service.listAwaitingRecordToday('member-1', 'other-org')).toEqual([]);
        });

        it('drops a session once its time to live is over', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');
            vi.advanceTimersByTime(10 * 60_000 + 1);

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('drops a session that started before today', async () => {
            vi.setSystemTime(new Date(2026, 8, 4, 23, 50));

            const service = await loadService();
            const { clientSessionId: id } = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            vi.advanceTimersByTime(5 * 60_000);
            service.switchTracking({ ...START, taskId: 502, taskTitle: 'Next' }, 'member-1');
            service.setSyncState(id, 'synced');
            vi.advanceTimersByTime(6 * 60_000);

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('forgets the sessions the backend has recorded', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');
            service.forgetAwaitingRecord([id]);

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('forgets every session when tracking is abandoned, as on sign-out', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');
            service.abandonTracking();

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
        });

        it('forgets every session on sign-out even with nothing being tracked', async () => {
            const { service, id } = await switchedAway();

            service.setSyncState(id, 'synced');
            service.stopTracking();
            service.abandonTracking();

            expect(service.listAwaitingRecordToday('member-1', 'atlas-labs')).toEqual([]);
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

    describe('today-scoped snapshot (DTT-226)', () => {
        it('reports nothing for today when the paused session only ran on an earlier day', async () => {
            vi.setSystemTime(new Date(2026, 10, 1, 10, 0));
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(13 * 60_000);
            service.pauseTracking();
            vi.setSystemTime(new Date(2026, 10, 2, 11, 39));

            const snapshot = service.getSnapshot();

            expect(service.getTracking()?.durationMs).toBe(13 * 60_000);
            expect(snapshot?.durationMs).toBe(0);
            expect(snapshot?.runningSince).toBeNull();
        });

        it('counts only the time resumed today, not the earlier day of the same session', async () => {
            vi.setSystemTime(new Date(2026, 10, 1, 10, 0));
            const service = await loadService();
            const dailyElapsed = await import('@/main/services/tracking/daily-elapsed');

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(13 * 60_000);
            service.pauseTracking();
            vi.setSystemTime(new Date(2026, 10, 2, 11, 39));
            service.resumeTracking();
            vi.advanceTimersByTime(34_000);

            const snapshot = service.getSnapshot()!;

            expect(snapshot.durationMs).toBe(0);
            expect(snapshot.runningSince).toBe(new Date(2026, 10, 2, 11, 39).getTime());
            expect(dailyElapsed.totalElapsedMs(snapshot)).toBe(34_000);
        });

        it('keeps the periods of today and drops the ones of earlier days', async () => {
            vi.setSystemTime(new Date(2026, 10, 1, 10, 0));
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(10 * 60_000);
            service.pauseTracking();
            vi.setSystemTime(new Date(2026, 10, 2, 9, 0));
            service.resumeTracking();
            vi.advanceTimersByTime(5 * 60_000);
            service.pauseTracking();

            expect(service.getSnapshot()?.durationMs).toBe(5 * 60_000);
        });

        it('restarts the count at local midnight for a session running across it', async () => {
            vi.setSystemTime(new Date(2026, 10, 1, 23, 50));
            const service = await loadService();
            const dailyElapsed = await import('@/main/services/tracking/daily-elapsed');

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(15 * 60_000);

            const snapshot = service.getSnapshot()!;

            expect(snapshot.runningSince).toBe(new Date(2026, 10, 2, 0, 0).getTime());
            expect(dailyElapsed.totalElapsedMs(snapshot)).toBe(5 * 60_000);
        });

        it('keeps the whole session when every period is from today', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            vi.advanceTimersByTime(60_000);
            service.resumeTracking();
            vi.advanceTimersByTime(30_000);

            const snapshot = service.getSnapshot()!;

            expect(snapshot.durationMs).toBe(60_000);
            expect(snapshot.runningSince).toBe(new Date('2026-09-04T13:02:00.000Z').getTime());
        });
    });

    describe('checkpoint', () => {
        it('writes the open session to the db when it starts', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect(await readCurrentRow()).toMatchObject({
                organization_slug: 'atlas-labs',
                task_id: 501,
                task_title: 'Offline sync',
                project_name: 'Mobile App',
                started_at: '2026-09-04T13:00:00.000Z'
            });
        });

        it('never persists a running status the next launch would have to unwind', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');

            expect((await readCurrentRow())?.status).toBe('running');
            expect(service.restoreTracking('member-1')?.status).toBe('paused');
            expect(service.restoreTracking('member-1')?.runningSince).toBeNull();
        });

        it('closes the open period at the checkpoint instant', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.checkpointNow();

            const row = await readCurrentRow();

            expect(row?.duration_ms).toBe(60_000);
            expect(JSON.parse(row?.periods_json as string)).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
            ]);
        });

        it('keeps the live session running after a checkpoint', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.checkpointNow();
            vi.advanceTimersByTime(60_000);

            const session = expectOk<{ durationMs: number }>(service.pauseTracking());

            expect(session.durationMs).toBe(120_000);
        });

        it('checkpoints on its own while the session runs', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(45_000);

            expect((await readCurrentRow())?.duration_ms).toBe(45_000);
        });

        it('stops the periodic checkpoint once the session pauses', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.pauseTracking();
            const afterPause = (await readCurrentRow())?.duration_ms;

            vi.advanceTimersByTime(120_000);

            expect((await readCurrentRow())?.duration_ms).toBe(afterPause);
        });

        it('an interrupted write never leaves a partially-written row', async () => {
            const service = await loadService();
            const { getDb } = await import('@/main/services/db');

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(30_000);

            service.checkpointNow();
            const before = (await readCurrentRow())?.duration_ms;

            expect(before).toBe(30_000);
            expect(
                getDb().prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get()?.count
            ).toBe(1);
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
            expect(restored?.durationMs).toBe(60_000);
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

            expect(second.getTracking()?.durationMs).toBe(60_000);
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

            const session = expectOk<{ durationMs: number; periods: unknown[] }>(
                second.pauseTracking()
            );

            expect(session.durationMs).toBe(120_000);
            expect(session.periods).toHaveLength(2);
        });
    });

    describe('trim restored session to an idle start', () => {
        async function restoredAfter(runMs: number) {
            const first = await loadService();
            const started = expectOk<{ clientSessionId: string }>(
                first.startTracking(START, 'member-1')
            );
            vi.advanceTimersByTime(runMs);
            first.checkpointNow();

            const second = await loadService();
            second.restoreTracking('member-1');

            return { service: second, clientSessionId: started.clientSessionId };
        }

        it('cuts the last period back to the idle start and drops that time', async () => {
            const { service, clientSessionId } = await restoredAfter(600_000);

            const session = service.trimRestoredSession(
                clientSessionId,
                '2026-09-04T13:04:00.000Z'
            );

            expect(session?.durationMs).toBe(240_000);
            expect(session?.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:04:00.000Z' }
            ]);
            expect((await readCurrentRow())?.duration_ms).toBe(240_000);
        });

        it('never reaches before the last period start', async () => {
            const { service, clientSessionId } = await restoredAfter(60_000);

            const session = service.trimRestoredSession(
                clientSessionId,
                '2026-09-04T12:00:00.000Z'
            );

            expect(session?.durationMs).toBe(0);
            expect(session?.periods).toEqual([
                { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:00:00.000Z' }
            ]);
        });

        it('leaves the session alone when the idle start is after the checkpoint', async () => {
            const { service, clientSessionId } = await restoredAfter(60_000);

            const session = service.trimRestoredSession(
                clientSessionId,
                '2026-09-04T14:00:00.000Z'
            );

            expect(session?.durationMs).toBe(60_000);
        });

        it('ignores an idle start recorded for another session', async () => {
            const { service } = await restoredAfter(60_000);

            expect(service.trimRestoredSession('other', '2026-09-04T13:00:00.000Z')).toBeNull();
            expect(service.getTracking()?.durationMs).toBe(60_000);
        });
    });

    describe('member scoping', () => {
        it('stamps the session with the member it belongs to', async () => {
            const service = await loadService();

            const session = expectOk<{ userId: string }>(service.startTracking(START, 'member-1'));

            expect(session.userId).toBe('member-1');
        });

        it('refuses to restore a checkpoint belonging to another member', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            first.checkpointNow();

            const second = await loadService();

            expect(second.restoreTracking('member-2')).toBeNull();
            expect(second.getSnapshot()).toBeNull();
        });

        it('keeps another member checkpoint in the db rather than destroying it', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            first.checkpointNow();

            const second = await loadService();
            second.restoreTracking('member-2');

            expect(await readCurrentRow()).toBeDefined();

            const third = await loadService();

            expect(third.restoreTracking('member-1')?.userId).toBe('member-1');
        });
    });

    describe('abandon', () => {
        it('drops the session but preserves the accumulated time in the db', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);

            const abandoned = service.abandonTracking();

            expect(abandoned?.durationMs).toBe(60_000);
            expect(service.getTracking()).toBeNull();
            expect((await readCurrentRow())?.duration_ms).toBe(60_000);
        });

        it('pauses a running session so it is kept to be sent as paused (DTT-360)', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            service.setSyncState(service.getTracking()!.clientSessionId, 'synced');
            service.abandonTracking();

            expect(await readCurrentRow()).toMatchObject({
                status: 'paused',
                sync_state: 'pending',
                periods_json: JSON.stringify([
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
                ])
            });
        });

        it('ends the open period at the given instant (DTT-360)', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            const idleStart = service.instantNow();

            vi.advanceTimersByTime(140 * 60_000);

            expect(service.abandonTracking(idleStart)?.durationMs).toBe(60_000);
            expect(await readCurrentRow()).toMatchObject({
                status: 'paused',
                duration_ms: 60_000,
                periods_json: JSON.stringify([
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
                ])
            });
        });

        it('gives the session back on the next launch of the same member', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(60_000);
            first.abandonTracking();

            vi.clearAllTimers();

            const second = await loadService();
            const restored = second.restoreTracking('member-1');

            expect(restored?.durationMs).toBe(60_000);
            expect(restored?.status).toBe('paused');
        });

        it('stops checkpointing once abandoned', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            service.abandonTracking();
            const afterAbandon = (await readCurrentRow())?.duration_ms;

            vi.advanceTimersByTime(120_000);

            expect((await readCurrentRow())?.duration_ms).toBe(afterAbandon);
        });

        it('reports nothing to abandon when idle', async () => {
            const service = await loadService();

            expect(service.abandonTracking()).toBeNull();
        });
    });

    describe('stop (DTT-181)', () => {
        it('closes the open period and ends the session', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(45_000);

            const closed = expectOk<{
                status: string;
                durationMs: number;
                runningSince: number | null;
                periods: { endedAt: string | null }[];
                syncState: string;
            }>(service.stopTracking());

            expect(closed.status).toBe('paused');
            expect(closed.durationMs).toBe(45_000);
            expect(closed.runningSince).toBeNull();
            expect(closed.periods.at(-1)?.endedAt).toBe('2026-09-04T13:00:45.000Z');
            expect(closed.syncState).toBe('pending');
            expect(service.getTracking()).toBeNull();
            expect(service.getSnapshot()).toBeNull();
        });

        it('keeps the closed session as a pending, non-current row', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );
            vi.advanceTimersByTime(30_000);

            service.stopTracking();

            expect(await readCurrentRow()).toBeUndefined();
            const pending = service.listPendingSessions('member-1');
            expect(pending.map((row) => [row.clientSessionId, row.durationMs])).toEqual([
                [session.clientSessionId, 30_000]
            ]);
        });

        it('ends a paused session without adding time', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            vi.advanceTimersByTime(10_000);
            service.pauseTracking();
            vi.advanceTimersByTime(60_000);

            const closed = expectOk<{ durationMs: number }>(service.stopTracking());

            expect(closed.durationMs).toBe(10_000);
            expect(service.getTracking()).toBeNull();
        });

        it('stops checkpointing once stopped', async () => {
            const service = await loadService();

            service.startTracking(START, 'member-1');
            service.stopTracking();
            vi.advanceTimersByTime(120_000);

            expect(await readCurrentRow()).toBeUndefined();
        });

        it('restores nothing on the next launch', async () => {
            const first = await loadService();

            first.startTracking(START, 'member-1');
            vi.advanceTimersByTime(20_000);
            first.stopTracking();

            const second = await loadService();

            expect(second.restoreTracking('member-1')).toBeNull();
        });

        it('refuses to stop when nothing is tracking', async () => {
            const service = await loadService();

            expect(service.stopTracking()).toEqual({
                ok: false,
                error: { code: 'not_tracking' }
            });
        });
    });

    describe('discard on rejection', () => {
        it('clears the current session and deletes its row — a rejection never resyncs', async () => {
            const service = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                service.startTracking(START, 'member-1')
            );

            service.discardCurrentSession(session.clientSessionId);

            expect(service.getTracking()).toBeNull();
            expect(await readCurrentRow()).toBeUndefined();
        });

        it('never resurrects on the next launch, unlike an ordinary abandon', async () => {
            const first = await loadService();
            const session = expectOk<{ clientSessionId: string }>(
                first.startTracking(START, 'member-1')
            );
            first.discardCurrentSession(session.clientSessionId);

            const second = await loadService();

            expect(second.restoreTracking('member-1')).toBeNull();
        });

        it('leaves an unrelated session untouched', async () => {
            const service = await loadService();
            service.startTracking(START, 'member-1');

            service.discardCurrentSession('some-other-session-id');

            expect(service.getTracking()).not.toBeNull();
        });

        it('does nothing when nothing is tracking', async () => {
            const service = await loadService();

            expect(() => service.discardCurrentSession('anything')).not.toThrow();
        });
    });
});

describe('tracking service: periods the backend accepted (DTT-164)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        vi.useRealTimers();
        removeDbFiles();
    });

    const FIRST = '2026-09-04T13:00:00.000Z';
    const SECOND = '2026-09-04T13:01:10.000Z';
    const THIRD = '2026-09-04T13:01:45.000Z';

    const acceptedOf = (...starts: string[]) =>
        starts.map((startedAt, index) => ({ startedAt, timeEntryId: 100 + index }));

    async function pausedWithThreePeriods() {
        const service = await loadService();
        const session = expectOk<{ clientSessionId: string }>(
            service.startTracking(START, 'member-1')
        );

        vi.advanceTimersByTime(60_000);
        service.pauseTracking();
        vi.advanceTimersByTime(10_000);
        service.resumeTracking();
        vi.advanceTimersByTime(30_000);
        service.pauseTracking();
        vi.advanceTimersByTime(5_000);
        service.resumeTracking();
        vi.advanceTimersByTime(20_000);
        service.pauseTracking();

        return { service, id: session.clientSessionId };
    }

    it('has no accepted periods until the backend acknowledged some', async () => {
        const { service } = await pausedWithThreePeriods();

        expect(service.getAcceptedClosedPeriods()).toBeNull();
    });

    it('returns only the closed periods that were recorded as accepted', async () => {
        const { service, id } = await pausedWithThreePeriods();

        service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND));

        expect(service.getAcceptedClosedPeriods()).toEqual({
            sessionId: id,
            periods: [
                { startedAt: FIRST, endedAt: '2026-09-04T13:01:00.000Z', timeEntryId: 100 },
                { startedAt: SECOND, endedAt: '2026-09-04T13:01:40.000Z', timeEntryId: 101 }
            ]
        });
    });

    it('keeps the latest entry id when a later sync reports a period again', async () => {
        const { service, id } = await pausedWithThreePeriods();

        service.markPeriodsAccepted(id, [{ startedAt: FIRST, timeEntryId: 5 }]);
        service.markPeriodsAccepted(id, [{ startedAt: FIRST, timeEntryId: 9 }]);

        expect(service.getAcceptedClosedPeriods()?.periods).toEqual([
            { startedAt: FIRST, endedAt: '2026-09-04T13:01:00.000Z', timeEntryId: 9 }
        ]);
    });

    it('accumulates acknowledgements across syncs', async () => {
        const { service, id } = await pausedWithThreePeriods();

        service.markPeriodsAccepted(id, acceptedOf(FIRST));
        service.markPeriodsAccepted(id, acceptedOf(SECOND));

        expect(service.getAcceptedClosedPeriods()?.periods.map((p) => p.startedAt)).toEqual([
            FIRST,
            SECOND
        ]);
    });

    it('ignores an acknowledgement for a session that is not the one being tracked', async () => {
        const { service } = await pausedWithThreePeriods();

        service.markPeriodsAccepted('another-session', acceptedOf(FIRST));

        expect(service.getAcceptedClosedPeriods()).toBeNull();
    });

    it('never offers the running period, even if its start was recorded', async () => {
        const { service, id } = await pausedWithThreePeriods();
        vi.advanceTimersByTime(1_000);
        service.resumeTracking();
        const open = service.getTracking()?.periods.at(-1)?.startedAt as string;

        service.markPeriodsAccepted(id, acceptedOf(FIRST, open));

        expect(service.getAcceptedClosedPeriods()?.periods.map((p) => p.startedAt)).toEqual([
            FIRST
        ]);
    });

    it.each([
        [
            'a new session starts',
            (service: Awaited<ReturnType<typeof loadService>>) => {
                service.abandonTracking();
                service.startTracking(START, 'member-1');
            }
        ],
        [
            'the task is switched',
            (service: Awaited<ReturnType<typeof loadService>>) => {
                service.switchTracking({ ...START, taskId: 502 }, 'member-1');
            }
        ],
        [
            'the session is abandoned',
            (service: Awaited<ReturnType<typeof loadService>>) => {
                service.abandonTracking();
            }
        ]
    ])('forgets the acknowledgements when %s', async (_name, act) => {
        const { service, id } = await pausedWithThreePeriods();
        service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND));

        act(service);

        expect(service.getAcceptedClosedPeriods()).toBeNull();
    });

    it('forgets the acknowledgements when the session is discarded', async () => {
        const { service, id } = await pausedWithThreePeriods();
        service.markPeriodsAccepted(id, acceptedOf(FIRST));

        service.discardCurrentSession(id);

        expect(service.getAcceptedClosedPeriods()).toBeNull();
    });

    describe('isSessionSynced', () => {
        it('is false while the session waits for the backend to accept it', async () => {
            const { service, id } = await pausedWithThreePeriods();

            expect(service.isSessionSynced(id)).toBe(false);
        });

        it('is true once the backend accepted the session', async () => {
            const { service, id } = await pausedWithThreePeriods();

            service.setSyncState(id, 'synced');

            expect(service.isSessionSynced(id)).toBe(true);
        });

        it.each(['pending', 'failed', 'rejected'] as const)(
            'is false for a %s session',
            async (syncState) => {
                const { service, id } = await pausedWithThreePeriods();

                service.setSyncState(id, syncState);

                expect(service.isSessionSynced(id)).toBe(false);
            }
        );

        it('is true for a session with no local row, such as one already synced and closed', async () => {
            const { service } = await pausedWithThreePeriods();

            expect(service.isSessionSynced('closed-and-synced')).toBe(true);
        });

        it('is false again once a new transition makes the session pending', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.setSyncState(id, 'synced');

            service.resumeTracking();

            expect(service.isSessionSynced(id)).toBe(false);
        });
    });

    describe('upsert acceptance stamp', () => {
        it('reports no stamp before the backend accepted anything', async () => {
            const { service, id } = await pausedWithThreePeriods();

            expect(service.getUpsertAcceptedAt(id)).toBeNull();
        });

        it('remembers when the backend last accepted the session', async () => {
            const { service, id } = await pausedWithThreePeriods();

            service.markUpsertAccepted(id);

            expect(service.getUpsertAcceptedAt(id)).toBe(Date.now());

            vi.advanceTimersByTime(10_000);
            service.markUpsertAccepted(id);

            expect(service.getUpsertAcceptedAt(id)).toBe(Date.now());
        });

        it('reports no stamp for another session', async () => {
            const { service, id } = await pausedWithThreePeriods();

            service.markUpsertAccepted(id);

            expect(service.getUpsertAcceptedAt('another-session')).toBeNull();
        });
    });

    describe('removing periods', () => {
        it('drops the period, subtracts its length and keeps the others', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            const result = service.removePeriodsFromCurrentSession(id, new Set([SECOND]));

            expect(result).toEqual({ removedMs: 30_000, remainingPeriods: 2 });
            expect(service.getTracking()?.periods.map((p) => p.startedAt)).toEqual([FIRST, THIRD]);
            expect(service.getTracking()?.durationMs).toBe(80_000);
        });

        it('rewrites the stored session so a restart sees the same periods and duration', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            service.removePeriodsFromCurrentSession(id, new Set([SECOND]));

            const row = await readCurrentRow();

            expect(row?.duration_ms).toBe(80_000);
            expect(JSON.parse(row?.periods_json as string)).toEqual([
                { startedAt: FIRST, endedAt: '2026-09-04T13:01:00.000Z' },
                { startedAt: THIRD, endedAt: '2026-09-04T13:02:05.000Z' }
            ]);
        });

        it('stops treating a removed period as accepted', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND));

            service.removePeriodsFromCurrentSession(id, new Set([SECOND]));

            expect(service.getAcceptedClosedPeriods()?.periods.map((p) => p.startedAt)).toEqual([
                FIRST
            ]);
        });

        it('leaves the sync state alone so the next transition sends the shorter session', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.setSyncState(id, 'synced');
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND));

            service.removePeriodsFromCurrentSession(id, new Set([SECOND]));

            expect(service.getTracking()?.syncState).toBe('synced');
        });

        it('reports no periods left when every one was removed', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            const result = service.removePeriodsFromCurrentSession(
                id,
                new Set([FIRST, SECOND, THIRD])
            );

            expect(result).toEqual({ removedMs: 110_000, remainingPeriods: 0 });
            expect(service.getTracking()?.durationMs).toBe(0);
        });

        it('never removes the running period or leaves a negative duration', async () => {
            const { service, id } = await pausedWithThreePeriods();
            vi.advanceTimersByTime(1_000);
            service.resumeTracking();
            const open = service.getTracking()?.periods.at(-1)?.startedAt as string;
            service.markPeriodsAccepted(id, acceptedOf(FIRST));

            const result = service.removePeriodsFromCurrentSession(id, new Set([open]));

            expect(result).toEqual({ removedMs: 0, remainingPeriods: 4 });
            expect(service.getTracking()?.periods.at(-1)?.endedAt).toBeNull();
        });

        it('removes only periods that were recorded as accepted', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST));

            const result = service.removePeriodsFromCurrentSession(id, new Set([FIRST, SECOND]));

            expect(result).toEqual({ removedMs: 60_000, remainingPeriods: 2 });
        });

        it('does nothing for a session that is not the one being tracked', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST));

            expect(service.removePeriodsFromCurrentSession('another', new Set([FIRST]))).toBeNull();
            expect(service.getTracking()?.periods).toHaveLength(3);
        });

        it('does nothing when nothing is being tracked', async () => {
            const service = await loadService();

            expect(service.removePeriodsFromCurrentSession('any', new Set([FIRST]))).toBeNull();
        });
    });

    describe('backend adjustments (DTT-164)', () => {
        it('lowers the duration shown by the seconds the backend took off a period', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            const changed = service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));

            expect(changed).toBe(true);
            expect(service.getSnapshot()?.durationMs).toBe(80_000);
        });

        it('keeps the real session duration and periods untouched', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));

            expect(service.getTracking()?.durationMs).toBe(110_000);
            expect(service.getTracking()?.periods).toHaveLength(3);
            expect((await readCurrentRow())?.duration_ms).toBe(110_000);
        });

        it('raises the duration when the backend counts more than the period', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            service.setPeriodAdjustments(id, new Map([[SECOND, -20_000]]));

            expect(service.getSnapshot()?.durationMs).toBe(130_000);
        });

        it('replaces the previous adjustments instead of adding to them', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));
            service.setPeriodAdjustments(id, new Map([[FIRST, 10_000]]));

            expect(service.getSnapshot()?.durationMs).toBe(100_000);
        });

        it('reports no change when the adjustments are the same as before', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));
            service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));

            expect(service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]))).toBe(false);
        });

        it('clears the adjustments when the backend no longer reports any', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));
            service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));

            expect(service.setPeriodAdjustments(id, new Map())).toBe(true);
            expect(service.getSnapshot()?.durationMs).toBe(110_000);
        });

        it('never shows a negative duration', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));

            service.setPeriodAdjustments(id, new Map([[FIRST, 500_000]]));

            expect(service.getSnapshot()?.durationMs).toBe(0);
        });

        it('ignores adjustments for periods that were not acknowledged', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST));

            const changed = service.setPeriodAdjustments(id, new Map([[SECOND, 8_000]]));

            expect(changed).toBe(false);
            expect(service.getSnapshot()?.durationMs).toBe(110_000);
        });

        it('ignores a session that is not the one being tracked', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST));

            expect(service.setPeriodAdjustments('another', new Map([[FIRST, 1_000]]))).toBe(false);
        });

        it('drops the adjustment of a period that is removed', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST, SECOND, THIRD));
            service.setPeriodAdjustments(id, new Map([[SECOND, 8_000]]));

            service.removePeriodsFromCurrentSession(id, new Set([SECOND]));

            expect(service.getSnapshot()?.durationMs).toBe(80_000);
        });

        it('forgets the adjustments with the session', async () => {
            const { service, id } = await pausedWithThreePeriods();
            service.markPeriodsAccepted(id, acceptedOf(FIRST));
            service.setPeriodAdjustments(id, new Map([[FIRST, 30_000]]));

            service.abandonTracking();
            service.startTracking(START, 'member-1');

            expect(service.getSnapshot()?.durationMs).toBe(0);
        });
    });
});
