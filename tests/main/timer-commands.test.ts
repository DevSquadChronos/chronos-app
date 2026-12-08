import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTask } from '@/contracts/organizations';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TimerCommand, TimerCommandDeps } from '@/main/types/timer-commands';

const mocks = vi.hoisted(() => ({
    activeOrganization: vi.fn(),
    knownOrganizations: vi.fn(),
    pendingPrompt: vi.fn(),
    listOrganizationTasks: vi.fn(),
    getTracking: vi.fn(),
    apiGet: vi.fn(),
    apiPost: vi.fn()
}));

vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: mocks.activeOrganization
}));
vi.mock('@/main/services/workspace', () => ({
    listOrganizationTasks: mocks.listOrganizationTasks,
    listKnownOrganizationSlugs: mocks.knownOrganizations,
    httpErrorCode: (status: number) =>
        status === 401
            ? 'session_expired'
            : status === 403 || status === 404
              ? 'forbidden'
              : 'unknown_error'
}));
vi.mock('@/main/services/idle', () => ({
    getPendingPrompt: mocks.pendingPrompt
}));
vi.mock('@/main/services/tracking', () => ({
    getTracking: mocks.getTracking
}));
vi.mock('@/main/services/api', () => ({
    api: { get: mocks.apiGet, post: mocks.apiPost },
    toOutcome: (
        result: { kind: string; data?: unknown; status?: number },
        map: {
            value: (data: unknown) => unknown;
            networkError: string;
            httpError: (status: number) => string;
        }
    ) =>
        result.kind === 'success'
            ? { ok: true, value: map.value(result.data) }
            : {
                  ok: false,
                  error: {
                      code:
                          result.kind === 'network-error'
                              ? map.networkError
                              : map.httpError(result.status ?? 0)
                  }
              },
    organizationPath: (slug: string, suffix: string) => `/api/organizations/${slug}${suffix}`
}));

const { configureTimerCommands, runTimerCommand, catchUpTimerCommands, resetTimerCommands } =
    await import('@/main/services/timer-commands');

function task(id: number, title: string): WorkspaceTask {
    return {
        id,
        title,
        jiraKey: null,
        project: { id: 7, name: 'Chronos' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null,
        pinnedToday: false,
        trackedSecondsAllTime: 0,
        timebox: null
    };
}

const stored = new Map<number, TimerCommand>();
const serverFailures: Array<{ suffix: string; result: unknown }> = [];

function command(overrides: Partial<TimerCommand> = {}): TimerCommand {
    const issued: TimerCommand = {
        id: 12,
        action: 'start',
        taskId: 42,
        organizationSlug: 'acme',
        expiresAt: Date.now() + 10_000,
        ...overrides
    };

    stored.set(issued.id, issued);

    return issued;
}

function failNext(suffix: '/claim' | '/complete', result: unknown): void {
    serverFailures.push({ suffix, result });
}

async function server(path: string): Promise<unknown> {
    const failure = serverFailures.findIndex(({ suffix }) => path.endsWith(suffix));

    if (failure !== -1) {
        return serverFailures.splice(failure, 1)[0].result;
    }

    const claimed = /\/commands\/(\d+)\/claim$/.exec(path);
    const issued = claimed ? stored.get(Number(claimed[1])) : undefined;

    if (!issued) {
        return { kind: 'success', data: {} };
    }

    return {
        kind: 'success',
        data: {
            command: {
                id: issued.id,
                action: issued.action,
                task_id: issued.taskId,
                status: 'claimed',
                expires_at: new Date(issued.expiresAt).toISOString()
            }
        }
    };
}

function deps(overrides: Partial<TimerCommandDeps> = {}): TimerCommandDeps {
    return {
        withSession: vi.fn((read: (token: string) => Promise<unknown>) =>
            read('desktop-token')
        ) as unknown as TimerCommandDeps['withSession'],
        startTrackedTask: vi.fn(() => ({ ok: true, tracking: null })),
        switchTrackedTask: vi.fn(() => ({ ok: true, tracking: null })),
        pauseTrackedSession: vi.fn(() => ({ ok: true, tracking: null })),
        resumeTrackedSession: vi.fn(() => ({ ok: true, tracking: null })),
        canTrack: vi.fn(() => true),
        ...overrides
    };
}

function reportedOutcome(): unknown {
    const call = mocks.apiPost.mock.calls.find(([path]: [string]) => path.endsWith('/complete'));

    return (call?.[1] as { body?: { outcome?: string } } | undefined)?.body?.outcome;
}

beforeEach(() => {
    resetTimerCommands();

    for (const mock of Object.values(mocks)) {
        mock.mockReset();
    }

    stored.clear();
    serverFailures.length = 0;
    mocks.apiPost.mockImplementation(server);
    mocks.listOrganizationTasks.mockResolvedValue({
        ok: true,
        value: [task(42, 'Checkout'), task(43, 'Homepage')]
    });
    mocks.getTracking.mockReturnValue(null);
    mocks.pendingPrompt.mockReturnValue(null);
    mocks.knownOrganizations.mockReturnValue([]);
});

function claimPaths(): string[] {
    return mocks.apiPost.mock.calls
        .map(([path]: [string]) => path)
        .filter((path: string) => path.endsWith('/claim'));
}

describe('timer commands from an AI assistant (DTT-319)', () => {
    it('claims the command, starts the task and reports it started', async () => {
        const active = deps();
        configureTimerCommands(active);

        await runTimerCommand(command());

        expect(mocks.apiPost.mock.calls[0][0]).toBe(
            '/api/organizations/acme/tracking/commands/12/claim'
        );
        expect(mocks.apiPost.mock.calls[0][1]).toMatchObject({ token: 'desktop-token' });
        expect(active.startTrackedTask).toHaveBeenCalledWith({
            organizationSlug: 'acme',
            taskId: 42,
            taskTitle: 'Checkout',
            projectName: 'Chronos'
        });
        expect(mocks.apiPost.mock.calls[1][0]).toBe(
            '/api/organizations/acme/tracking/commands/12/complete'
        );
        expect(reportedOutcome()).toBe('started');
    });

    it('switches when another task runs, so the running one is paused first', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 43,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });

        await runTimerCommand(command());

        expect(active.switchTrackedTask).toHaveBeenCalledWith(
            expect.objectContaining({ taskId: 42 })
        );
        expect(active.startTrackedTask).not.toHaveBeenCalled();
        expect(reportedOutcome()).toBe('started');
    });

    it('says the task was already running, or resumes it when it was paused', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });

        await runTimerCommand(command({ id: 1 }));

        expect(reportedOutcome()).toBe('already_running');

        mocks.apiPost.mockClear();
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.PAUSED
        });

        await runTimerCommand(command({ id: 2 }));

        expect(active.resumeTrackedSession).toHaveBeenCalledTimes(1);
        expect(reportedOutcome()).toBe('started');
    });

    it('pauses a running timer and says when nothing was running', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });

        await runTimerCommand(command({ id: 1, action: 'pause', taskId: null }));

        expect(active.pauseTrackedSession).toHaveBeenCalledTimes(1);
        expect(reportedOutcome()).toBe('paused');

        mocks.apiPost.mockClear();
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.PAUSED
        });

        await runTimerCommand(command({ id: 2, action: 'pause', taskId: null }));

        expect(active.pauseTrackedSession).toHaveBeenCalledTimes(1);
        expect(reportedOutcome()).toBe('already_paused');
    });

    it('reports a missing task, missing Screen Recording, and a failed task fetch', async () => {
        configureTimerCommands(deps());

        await runTimerCommand(command({ id: 1, taskId: 99 }));

        expect(reportedOutcome()).toBe('unknown_task');

        mocks.apiPost.mockClear();
        const blocked = deps({ canTrack: () => false });
        configureTimerCommands(blocked);

        await runTimerCommand(command({ id: 2 }));

        expect(reportedOutcome()).toBe('screen_recording_required');
        expect(blocked.startTrackedTask).not.toHaveBeenCalled();

        mocks.apiPost.mockClear();
        configureTimerCommands(deps());
        mocks.listOrganizationTasks.mockResolvedValueOnce({
            ok: false,
            error: { code: 'network_error' }
        });

        await runTimerCommand(command({ id: 4 }));

        expect(reportedOutcome()).toBe('failed');

        mocks.apiPost.mockClear();
        configureTimerCommands(
            deps({
                startTrackedTask: vi.fn(() => ({ ok: false, error: { code: 'unknown_error' } }))
            })
        );

        await runTimerCommand(command({ id: 3 }));

        expect(reportedOutcome()).toBe('failed');
    });

    it('does nothing when another desktop app already claimed the command', async () => {
        const active = deps();
        configureTimerCommands(active);
        failNext('/claim', { kind: 'http-error', status: 409, data: {} });

        await runTimerCommand(command());

        expect(mocks.apiPost).toHaveBeenCalledTimes(1);
        expect(active.startTrackedTask).not.toHaveBeenCalled();
    });

    it('refuses to touch a timer that runs in another organization', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'globex',
            status: TRACKING_STATUS.RUNNING
        });

        await runTimerCommand(command({ id: 1, action: 'pause', taskId: null }));

        expect(reportedOutcome()).toBe('other_organization');

        mocks.apiPost.mockClear();

        await runTimerCommand(command({ id: 2 }));

        expect(reportedOutcome()).toBe('other_organization');
        expect(active.pauseTrackedSession).not.toHaveBeenCalled();
        expect(active.switchTrackedTask).not.toHaveBeenCalled();
        expect(active.resumeTrackedSession).not.toHaveBeenCalled();
    });

    it('can leave a timer that is only paused in another organization, like the app does', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'globex',
            status: TRACKING_STATUS.PAUSED
        });

        await runTimerCommand(command({ id: 1, action: 'pause', taskId: null }));

        expect(reportedOutcome()).toBe('already_paused');

        mocks.apiPost.mockClear();

        await runTimerCommand(command({ id: 2 }));

        expect(active.switchTrackedTask).toHaveBeenCalledWith(
            expect.objectContaining({ organizationSlug: 'acme', taskId: 42 })
        );
        expect(reportedOutcome()).toBe('started');
    });

    it('checks again after fetching the tasks, in case a timer started elsewhere meanwhile', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.listOrganizationTasks.mockImplementationOnce(async () => {
            mocks.getTracking.mockReturnValue({
                taskId: 7,
                organizationSlug: 'globex',
                status: TRACKING_STATUS.RUNNING
            });

            return { ok: true, value: [task(42, 'Checkout')] };
        });

        await runTimerCommand(command());

        expect(active.switchTrackedTask).not.toHaveBeenCalled();
        expect(active.startTrackedTask).not.toHaveBeenCalled();
        expect(reportedOutcome()).toBe('other_organization');
    });

    it('does not start over the idle question that opened while fetching the tasks', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.listOrganizationTasks.mockImplementationOnce(async () => {
            mocks.pendingPrompt.mockReturnValue({ episodeId: 'e2' });

            return { ok: true, value: [task(42, 'Checkout')] };
        });

        await runTimerCommand(command());

        expect(active.startTrackedTask).not.toHaveBeenCalled();
        expect(reportedOutcome()).toBe('idle_prompt_open');
    });

    it('waits a little longer before each retry instead of hammering the server', async () => {
        vi.useFakeTimers();

        try {
            configureTimerCommands(deps());
            failNext('/claim', { kind: 'http-error', status: 429 });
            failNext('/claim', { kind: 'http-error', status: 429 });

            const running = runTimerCommand(command());

            await vi.advanceTimersByTimeAsync(0);
            expect(claimPaths()).toHaveLength(1);

            await vi.advanceTimersByTimeAsync(249);
            expect(claimPaths()).toHaveLength(1);

            await vi.advanceTimersByTimeAsync(1);
            expect(claimPaths()).toHaveLength(2);

            await vi.advanceTimersByTimeAsync(749);
            expect(claimPaths()).toHaveLength(2);

            await vi.advanceTimersByTimeAsync(1);
            expect(claimPaths()).toHaveLength(3);

            await running;
        } finally {
            vi.useRealTimers();
        }
    });

    it('runs the next command while the last report is still being retried', async () => {
        vi.useFakeTimers();

        try {
            const active = deps();
            configureTimerCommands(active);
            failNext('/complete', { kind: 'network-error' });
            failNext('/complete', { kind: 'network-error' });

            const first = runTimerCommand(command({ id: 12 }));
            const second = runTimerCommand(command({ id: 13, taskId: 43 }));

            await vi.advanceTimersByTimeAsync(0);
            expect(claimPaths()).toHaveLength(2);
            expect(active.startTrackedTask).toHaveBeenCalledTimes(2);

            await vi.advanceTimersByTimeAsync(1_000);
            await Promise.all([first, second]);

            const reports = mocks.apiPost.mock.calls.filter(([path]: [string]) =>
                path.endsWith('/complete')
            );

            expect(reports).toHaveLength(4);
        } finally {
            vi.useRealTimers();
        }
    });

    it('treats a report the server already has as reported, without retrying', async () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        configureTimerCommands(deps());
        failNext('/complete', { kind: 'http-error', status: 409 });

        await runTimerCommand(command());

        const completes = mocks.apiPost.mock.calls.filter(([path]: [string]) =>
            path.endsWith('/complete')
        );

        expect(completes).toHaveLength(1);
        expect(info).toHaveBeenCalledWith(
            '[timer-commands]',
            'start',
            'started',
            'report already closed'
        );
        info.mockRestore();
    });

    it('marks a command the server refuses with 403 as handled, like a 404', async () => {
        const active = deps();
        configureTimerCommands(active);
        failNext('/claim', { kind: 'http-error', status: 403 });

        await runTimerCommand(command());
        await runTimerCommand(command());

        expect(claimPaths()).toHaveLength(1);
        expect(active.startTrackedTask).not.toHaveBeenCalled();
    });

    it('waits for the idle question to be answered before changing the timer', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.pendingPrompt.mockReturnValue({ episodeId: 'e1' });
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });

        await runTimerCommand(command({ action: 'pause', taskId: null }));

        expect(reportedOutcome()).toBe('idle_prompt_open');
        expect(active.pauseTrackedSession).not.toHaveBeenCalled();
    });

    it('runs commands one at a time in the order they arrive', async () => {
        let running = false;
        const active = deps({
            startTrackedTask: vi.fn(() => {
                running = true;

                return { ok: true, tracking: null };
            }),
            pauseTrackedSession: vi.fn(() => {
                running = false;

                return { ok: true, tracking: null };
            })
        });
        configureTimerCommands(active);
        mocks.getTracking.mockImplementation(() =>
            running
                ? { taskId: 42, organizationSlug: 'acme', status: TRACKING_STATUS.RUNNING }
                : null
        );

        await Promise.all([
            runTimerCommand(command({ id: 1 })),
            runTimerCommand(command({ id: 2, action: 'pause', taskId: null }))
        ]);

        expect(running).toBe(false);
        expect(active.pauseTrackedSession).toHaveBeenCalledTimes(1);
    });

    it('runs a command even when the computer clock is ahead of the server', async () => {
        const active = deps();
        configureTimerCommands(active);

        await runTimerCommand(command({ expiresAt: Date.now() - 60_000 }));

        expect(active.startTrackedTask).toHaveBeenCalledTimes(1);
    });

    it('never runs the same command twice, even when it arrives twice at once', async () => {
        const active = deps();
        configureTimerCommands(active);

        await Promise.all([runTimerCommand(command()), runTimerCommand(command())]);
        await runTimerCommand(command());

        expect(claimPaths()).toHaveLength(1);
        expect(active.startTrackedTask).toHaveBeenCalledTimes(1);
    });

    it('claims again when a claim fails on the network or the server, then gives up', async () => {
        const active = deps();
        configureTimerCommands(active);
        failNext('/claim', { kind: 'network-error' });
        failNext('/claim', { kind: 'http-error', status: 503 });

        await runTimerCommand(command({ id: 1 }));

        expect(claimPaths()).toHaveLength(3);
        expect(active.startTrackedTask).toHaveBeenCalledTimes(1);

        for (let attempt = 0; attempt < 3; attempt++) {
            failNext('/claim', { kind: 'network-error' });
        }

        await runTimerCommand(command({ id: 2 }));

        expect(claimPaths()).toHaveLength(6);
        expect(active.startTrackedTask).toHaveBeenCalledTimes(1);

        await runTimerCommand(command({ id: 2 }));

        expect(claimPaths()).toHaveLength(7);
        expect(active.startTrackedTask).toHaveBeenCalledTimes(2);
    });

    it('runs what the server stored, not what the broadcast said', async () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const active = deps();
        configureTimerCommands(active);
        mocks.getTracking.mockReturnValue({
            taskId: 43,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });
        command({ id: 7, action: 'pause', taskId: null });

        await runTimerCommand({
            id: 7,
            action: 'start',
            taskId: 42,
            organizationSlug: 'acme',
            expiresAt: Date.now() + 10_000
        });

        expect(active.switchTrackedTask).not.toHaveBeenCalled();
        expect(active.pauseTrackedSession).toHaveBeenCalledTimes(1);
        expect(reportedOutcome()).toBe('paused');
        expect(info).toHaveBeenCalledWith('[timer-commands]', 'pause', 'paused', 'report saved');
    });

    it('reports a failure when the claim answer has no readable command', async () => {
        const active = deps();
        configureTimerCommands(active);

        await runTimerCommand({
            id: 8,
            action: 'start',
            taskId: 42,
            organizationSlug: 'acme',
            expiresAt: Date.now() + 10_000
        });

        expect(active.startTrackedTask).not.toHaveBeenCalled();
        expect(reportedOutcome()).toBe('failed');
    });

    it('retries the report when the network drops, so the assistant still hears back', async () => {
        configureTimerCommands(deps());
        failNext('/complete', { kind: 'network-error' });
        failNext('/complete', { kind: 'http-error', status: 500 });

        await runTimerCommand(command());

        const completes = mocks.apiPost.mock.calls.filter(([path]: [string]) =>
            path.endsWith('/complete')
        );

        expect(completes).toHaveLength(3);
    });

    it('never retries a command the server says is gone or not theirs', async () => {
        const active = deps();
        configureTimerCommands(active);
        failNext('/claim', { kind: 'http-error', status: 404 });

        await runTimerCommand(command());
        await runTimerCommand(command());

        expect(claimPaths()).toHaveLength(1);
        expect(active.startTrackedTask).not.toHaveBeenCalled();
    });

    it('goes through the shared session check, so an expired session signs the app out', async () => {
        const withSession = vi.fn(async () => ({
            ok: false,
            error: { code: 'session_expired' }
        })) as unknown as TimerCommandDeps['withSession'];
        const active = deps({ withSession });
        configureTimerCommands(active);

        await runTimerCommand(command());

        expect(withSession).toHaveBeenCalledTimes(1);
        expect(active.startTrackedTask).not.toHaveBeenCalled();
    });

    it('fetches the commands missed while offline for every organization', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.activeOrganization.mockReturnValue('acme');
        mocks.knownOrganizations.mockReturnValue(['acme', 'globex']);
        mocks.getTracking.mockReturnValue({
            taskId: 42,
            organizationSlug: 'acme',
            status: TRACKING_STATUS.RUNNING
        });
        const pendingFromServer = {
            kind: 'success',
            data: {
                commands: [
                    {
                        id: 30,
                        action: 'pause',
                        task_id: null,
                        status: 'pending',
                        expires_at: new Date(Date.now() + 5_000).toISOString()
                    },
                    { id: 31, action: 'stop', task_id: null, expires_at: 'soon' }
                ]
            }
        };

        mocks.apiGet.mockImplementation(async (path: string) =>
            path.includes('globex')
                ? { kind: 'success', data: { commands: [] } }
                : pendingFromServer
        );

        command({ id: 30, action: 'pause', taskId: null });

        await catchUpTimerCommands();

        expect(mocks.apiGet.mock.calls.map(([path]: [string]) => path)).toEqual([
            '/api/organizations/acme/tracking/commands',
            '/api/organizations/globex/tracking/commands'
        ]);
        expect(active.pauseTrackedSession).toHaveBeenCalledTimes(1);
        expect(mocks.apiPost.mock.calls.map(([path]: [string]) => path)).toEqual([
            '/api/organizations/acme/tracking/commands/30/claim',
            '/api/organizations/acme/tracking/commands/30/complete'
        ]);
    });

    it('keeps catching up with the other organizations when one fetch throws', async () => {
        const active = deps();
        configureTimerCommands(active);
        mocks.knownOrganizations.mockReturnValue(['acme', 'globex']);
        mocks.apiGet.mockImplementation(async (path: string) => {
            if (path.includes('acme')) {
                throw new Error('socket hang up');
            }

            return { kind: 'success', data: { commands: [] } };
        });

        await expect(catchUpTimerCommands()).resolves.toBeUndefined();
        expect(mocks.apiGet).toHaveBeenCalledTimes(2);
    });

    it('skips the catch up without an active organization or when the fetch fails', async () => {
        configureTimerCommands(deps());

        await catchUpTimerCommands();

        expect(mocks.apiGet).not.toHaveBeenCalled();

        mocks.activeOrganization.mockReturnValue('acme');
        mocks.apiGet.mockResolvedValue({ kind: 'network-error' });

        await catchUpTimerCommands();

        expect(mocks.apiPost).not.toHaveBeenCalled();
    });
});
