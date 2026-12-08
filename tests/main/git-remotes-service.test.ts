import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GitRemoteMonitorHandlers } from '@/main/services/git-remotes/monitor';

const HOME = '/Users/ana';
const REPO = `${HOME}/Projects/chronos/.git/config`;
const DOCS_REPO = `${HOME}/Documents/app/.git/config`;

const readSession = vi.fn();
const isGitRemoteMonitoringEnabled = vi.fn();
const startGitRemoteMonitor = vi.fn();
const stopGitRemoteMonitor = vi.fn();
const isGitRemoteMonitorRunning = vi.fn();
const persistEvents = vi.fn();
const flushGitRemoteQueue = vi.fn();
const discardFor = vi.fn();
const probeProtectedFolders = vi.fn();
const reprobeDenied = vi.fn();
const deniedFolderPaths = vi.fn();
const noteReadDenied = vi.fn();
const resetProtectedFolders = vi.fn();
const lstat = vi.fn();
const readFile = vi.fn();
const files = new Map<string, string>();

vi.mock('node:os', () => ({ homedir: () => HOME }));

vi.mock('node:fs/promises', () => ({
    lstat: (...args: unknown[]) => lstat(...args),
    readFile: (...args: unknown[]) => readFile(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    isGitRemoteMonitoringEnabled: (...args: unknown[]) => isGitRemoteMonitoringEnabled(...args)
}));

vi.mock('@/main/services/git-remotes/monitor', () => ({
    startGitRemoteMonitor: (...args: unknown[]) => startGitRemoteMonitor(...args),
    stopGitRemoteMonitor: (...args: unknown[]) => stopGitRemoteMonitor(...args),
    isGitRemoteMonitorRunning: (...args: unknown[]) => isGitRemoteMonitorRunning(...args)
}));

vi.mock('@/main/services/git-remotes/queue', () => ({
    persistEvents: (...args: unknown[]) => persistEvents(...args),
    flushGitRemoteQueue: (...args: unknown[]) => flushGitRemoteQueue(...args),
    discardFor: (...args: unknown[]) => discardFor(...args)
}));

vi.mock('@/main/services/git-remotes/protected-folders', () => ({
    probeProtectedFolders: (...args: unknown[]) => probeProtectedFolders(...args),
    reprobeDenied: (...args: unknown[]) => reprobeDenied(...args),
    deniedFolderPaths: (...args: unknown[]) => deniedFolderPaths(...args),
    noteReadDenied: (...args: unknown[]) => noteReadDenied(...args),
    resetProtectedFolders: (...args: unknown[]) => resetProtectedFolders(...args)
}));

function errno(code: string): NodeJS.ErrnoException {
    return Object.assign(new Error(code), { code });
}

function remoteConfig(url: string): string {
    return `[remote "origin"]\n\turl = ${url}\n`;
}

async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(600);
}

async function loadService() {
    vi.resetModules();

    const { setActiveOrganizationSlug } = await import('@/main/services/active-organization');

    return {
        ...(await import('@/main/services/git-remotes')),
        setActiveOrganization: setActiveOrganizationSlug
    };
}

function handlers(call = 0): GitRemoteMonitorHandlers {
    return startGitRemoteMonitor.mock.calls[call][0] as GitRemoteMonitorHandlers;
}

async function startedService() {
    const service = await loadService();

    service.setActiveOrganization('atlas-labs');
    await service.reconcileGitRemoteMonitoring();

    const current = handlers();
    const args = current.prepareSpawn();

    return { service, current, args };
}

function persistedActions(): string[] {
    return persistEvents.mock.calls.flatMap(([, events]) =>
        (events as { action: string; remoteName: string }[]).map(
            (event) => `${event.action}:${event.remoteName}`
        )
    );
}

describe('git remotes service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        files.clear();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        vi.setSystemTime(new Date('2026-10-15T12:00:00.000Z'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        isGitRemoteMonitoringEnabled.mockReturnValue(true);
        isGitRemoteMonitorRunning.mockReturnValue(false);
        startGitRemoteMonitor.mockImplementation(() =>
            isGitRemoteMonitorRunning.mockReturnValue(true)
        );
        stopGitRemoteMonitor.mockImplementation(() =>
            isGitRemoteMonitorRunning.mockReturnValue(false)
        );
        persistEvents.mockImplementation((_context, events: unknown[]) => events.length);
        flushGitRemoteQueue.mockResolvedValue(undefined);
        probeProtectedFolders.mockResolvedValue(undefined);
        reprobeDenied.mockResolvedValue([]);
        deniedFolderPaths.mockReturnValue([]);
        lstat.mockImplementation(async (path: string) => {
            if (!files.has(path)) {
                throw errno('ENOENT');
            }

            return { isFile: () => true, size: files.get(path)!.length };
        });
        readFile.mockImplementation(async (path: string) => files.get(path));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe('reconcile', () => {
        it('probes protected folders, then starts with a silent scan of home', async () => {
            deniedFolderPaths.mockReturnValue([`${HOME}/Documents`]);
            const { args } = await startedService();

            expect(probeProtectedFolders).toHaveBeenCalledWith(HOME);
            expect(probeProtectedFolders.mock.invocationCallOrder[0]).toBeLessThan(
                startGitRemoteMonitor.mock.invocationCallOrder[0]
            );
            expect(args).toEqual(['--scan', HOME, '--skip', `${HOME}/Documents`]);
        });

        it.each([
            ['no session', () => readSession.mockReturnValue(null)],
            ['the setting off', () => isGitRemoteMonitoringEnabled.mockReturnValue(false)]
        ])('does not start with %s', async (_label, arrange) => {
            arrange();
            const service = await loadService();

            service.setActiveOrganization('atlas-labs');
            await service.reconcileGitRemoteMonitoring();

            expect(startGitRemoteMonitor).not.toHaveBeenCalled();
        });

        it('does not start without an active organization', async () => {
            const service = await loadService();

            await service.reconcileGitRemoteMonitoring();

            expect(startGitRemoteMonitor).not.toHaveBeenCalled();
        });
    });

    describe('starting point', () => {
        it('records existing repositories silently during the scan', async () => {
            const { current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            expect(persistedActions()).toEqual([]);
        });

        it('reports a change to a recorded repository with its previous url', async () => {
            const { current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            files.set(REPO, remoteConfig('git@github.com:me/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: false });
            await settle();

            expect(persistEvents).toHaveBeenCalledWith(
                {
                    userId: 'member-1',
                    organizationSlug: 'atlas-labs',
                    occurredAt: '2026-10-15T12:00:01+00:00'
                },
                [
                    expect.objectContaining({
                        action: 'changed',
                        url: 'git@github.com:me/chronos.git',
                        previousUrl: 'https://github.com/org/chronos.git'
                    })
                ]
            );
            expect(flushGitRemoteQueue).toHaveBeenCalled();
        });

        it('reports a repository that appears after the scan as added', async () => {
            const { current } = await startedService();

            current.onLine({ type: 'scan-done', root: HOME });
            files.set(REPO, remoteConfig('https://github.com/octocat/hello.git'));
            current.onLine({ type: 'config', path: REPO, scan: false });
            await settle();

            expect(persistedActions()).toEqual(['added:origin']);
        });

        it('does not treat sidecar rescans after a reset as silent', async () => {
            const { current } = await startedService();

            current.onLine({ type: 'scan-done', root: HOME });
            current.onLine({ type: 'reset', reason: 'dropped' });
            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            await settle();

            expect(persistedActions()).toEqual(['added:origin']);
        });

        it('starts from a new silent scan after a crash respawn, forgetting known remotes', async () => {
            const { current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            expect(current.prepareSpawn()).toEqual(['--scan', HOME]);

            files.set(REPO, remoteConfig('git@github.com:me/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            expect(persistEvents).not.toHaveBeenCalled();
        });

        it('debounces repeated lines for the same path into one read', async () => {
            const { current } = await startedService();

            current.onLine({ type: 'config', path: REPO, scan: false });
            current.onLine({ type: 'config', path: REPO, scan: false });
            current.onLine({ type: 'config', path: REPO, scan: false });
            await settle();

            expect(lstat).toHaveBeenCalledTimes(1);
        });
    });

    describe('stop', () => {
        it('clears known remotes and drops pending reads', async () => {
            const { service, current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'scan-done', root: HOME });
            current.onLine({ type: 'config', path: REPO, scan: false });
            service.stopGitRemoteMonitoring();
            await settle();

            expect(stopGitRemoteMonitor).toHaveBeenCalled();
            expect(resetProtectedFolders).toHaveBeenCalled();
            expect(lstat).not.toHaveBeenCalled();
        });

        it('ignores a read that finishes after monitoring stopped', async () => {
            const { service, current } = await startedService();
            let release: (value: unknown) => void = () => undefined;

            current.onLine({ type: 'scan-done', root: HOME });
            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            lstat.mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        release = resolve;
                    })
            );
            current.onLine({ type: 'config', path: REPO, scan: false });
            await vi.advanceTimersByTimeAsync(600);
            service.stopGitRemoteMonitoring();
            release({ isFile: () => true, size: 10 });
            await settle();

            expect(persistEvents).not.toHaveBeenCalled();
        });

        it('drops the organization queue and stops when the setting turns off', async () => {
            const { service } = await startedService();

            isGitRemoteMonitoringEnabled.mockReturnValue(false);
            await service.applyGitRemoteMonitoringSetting();

            expect(discardFor).toHaveBeenCalledWith('member-1', 'atlas-labs');
            expect(stopGitRemoteMonitor).toHaveBeenCalled();
        });

        it('starts from a new silent scan when the setting turns back on', async () => {
            const { service, current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            isGitRemoteMonitoringEnabled.mockReturnValue(false);
            await service.applyGitRemoteMonitoringSetting();
            files.set(REPO, remoteConfig('git@github.com:me/chronos.git'));
            isGitRemoteMonitoringEnabled.mockReturnValue(true);
            await service.applyGitRemoteMonitoringSetting();

            const restarted = handlers(1);
            restarted.prepareSpawn();
            restarted.onLine({ type: 'config', path: REPO, scan: true });
            restarted.onLine({ type: 'scan-done', root: HOME });
            await settle();

            expect(persistEvents).not.toHaveBeenCalled();
        });
    });

    describe('protected folders', () => {
        it('notes a denied read instead of persisting anything', async () => {
            const { current } = await startedService();

            current.onLine({ type: 'scan-done', root: HOME });
            lstat.mockRejectedValueOnce(errno('EPERM'));
            current.onLine({ type: 'config', path: DOCS_REPO, scan: false });
            await settle();

            expect(noteReadDenied).toHaveBeenCalledWith(HOME, DOCS_REPO);
            expect(persistEvents).not.toHaveBeenCalled();
        });

        it('restarts the sidecar with a silent scan of a newly granted folder, keeping known remotes', async () => {
            const { service, current } = await startedService();

            files.set(REPO, remoteConfig('https://github.com/org/chronos.git'));
            current.onLine({ type: 'config', path: REPO, scan: true });
            current.onLine({ type: 'scan-done', root: HOME });
            await settle();

            reprobeDenied.mockResolvedValue([`${HOME}/Documents`]);
            await service.reconcileGitRemoteMonitoring();

            expect(stopGitRemoteMonitor).toHaveBeenCalled();
            expect(startGitRemoteMonitor).toHaveBeenCalledTimes(2);

            const restarted = handlers(1);
            expect(restarted.prepareSpawn()).toEqual(['--scan', `${HOME}/Documents`]);

            files.set(DOCS_REPO, remoteConfig('https://github.com/org/app.git'));
            restarted.onLine({ type: 'config', path: DOCS_REPO, scan: true });
            files.set(REPO, remoteConfig('git@github.com:me/chronos.git'));
            restarted.onLine({ type: 'config', path: REPO, scan: false });
            await settle();

            expect(persistedActions()).toEqual(['changed:origin']);
        });

        it('rescans home too when a folder is granted before the home scan finished', async () => {
            const { service } = await startedService();

            reprobeDenied.mockResolvedValue([`${HOME}/Desktop`]);
            await service.reconcileGitRemoteMonitoring();

            expect(handlers(1).prepareSpawn()).toEqual([
                '--scan',
                HOME,
                '--scan',
                `${HOME}/Desktop`
            ]);
        });
    });

    it('ignores oversized or non-regular config files', async () => {
        const { current } = await startedService();

        current.onLine({ type: 'scan-done', root: HOME });
        lstat.mockResolvedValueOnce({ isFile: () => true, size: 2 * 1024 * 1024 });
        current.onLine({ type: 'config', path: REPO, scan: false });
        await settle();

        expect(readFile).not.toHaveBeenCalled();
        expect(persistEvents).not.toHaveBeenCalled();
    });
});
