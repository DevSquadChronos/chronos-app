import { EventEmitter } from 'node:events';
import { homedir } from 'node:os';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.fn();

vi.mock('node:child_process', () => ({
    spawn: (...args: unknown[]) => spawnMock(...args)
}));

vi.mock('electron', () => ({
    app: { isPackaged: false },
    powerMonitor: { getSystemIdleTime: () => 0 }
}));

type FakeChild = EventEmitter & {
    stdin: PassThrough;
    stdout: Readable;
    stderr: Readable;
    kill: ReturnType<typeof vi.fn>;
};

const HOME = homedir();
const CONFIG = `${HOME}/Projects/chronos/.git/config`;

function createFakeChild(): FakeChild {
    const child = new EventEmitter() as FakeChild;

    child.stdin = new PassThrough();
    child.stdout = new Readable({ read() {} });
    child.stderr = new Readable({ read() {} });
    child.kill = vi.fn();

    return child;
}

function emitLine(child: FakeChild, line: unknown): void {
    child.stdout.push(Buffer.from(`${typeof line === 'string' ? line : JSON.stringify(line)}\n`));
}

function flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

async function loadMonitor() {
    vi.resetModules();

    return import('@/main/services/git-remotes/monitor');
}

describe('git remotes monitor', () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;
    const onLine = vi.fn();
    const prepareSpawn = vi.fn();

    beforeEach(() => {
        spawnMock.mockReset();
        onLine.mockReset();
        prepareSpawn.mockReset().mockReturnValue(['--scan', HOME]);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('spawns the sidecar in git mode with the prepared arguments', async () => {
        spawnMock.mockReturnValue(createFakeChild());
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });

        expect(spawnMock).toHaveBeenCalledWith(
            expect.stringContaining('ChronosActivityTracker'),
            ['git', '--scan', HOME],
            { stdio: ['pipe', 'pipe', 'pipe'] }
        );
        expect(monitor.isGitRemoteMonitorRunning()).toBe(true);
    });

    it('forwards every valid line type', async () => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });
        emitLine(child, { type: 'ready' });
        emitLine(child, { type: 'config', path: CONFIG, scan: true });
        emitLine(child, { type: 'scan-done', root: HOME });
        emitLine(child, { type: 'reset', reason: 'dropped' });
        await flush();

        expect(onLine.mock.calls.map(([line]) => line)).toEqual([
            { type: 'ready' },
            { type: 'config', path: CONFIG, scan: true },
            { type: 'scan-done', root: HOME },
            { type: 'reset', reason: 'dropped' }
        ]);
    });

    it.each([
        ['invalid JSON', '{nope'],
        ['an unknown type', { type: 'cursor', eventId: '1' }],
        ['a relative path', { type: 'config', path: 'Projects/.git/config', scan: false }],
        ['a path outside home', { type: 'config', path: '/etc/.git/config', scan: false }],
        [
            'a path with ..',
            { type: 'config', path: `${HOME}/a/../../root/.git/config`, scan: false }
        ],
        ['a non-config file', { type: 'config', path: `${HOME}/a/.git/HEAD`, scan: false }],
        ['a config outside .git', { type: 'config', path: `${HOME}/a/config`, scan: false }]
    ])('drops %s without logging the content', async (_label, line) => {
        const child = createFakeChild();
        spawnMock.mockReturnValue(child);
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });
        emitLine(child, line);
        await flush();

        expect(onLine).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(
            '[git-remotes-monitor] invalid line from sidecar, dropped'
        );
    });

    it('accepts submodule config paths', async () => {
        const monitor = await loadMonitor();

        expect(monitor.isAllowedConfigPath(`${HOME}/p/.git/modules/lib/ui/config`, HOME)).toBe(
            true
        );
    });

    it('respawns with fresh arguments using 1s, 2s, 4s backoff, then gives up', async () => {
        const children = [
            createFakeChild(),
            createFakeChild(),
            createFakeChild(),
            createFakeChild()
        ];
        children.forEach((child) => spawnMock.mockReturnValueOnce(child));
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });

        for (const [index, delay] of [1_000, 2_000, 4_000].entries()) {
            children[index].emit('exit', 1);
            vi.advanceTimersByTime(delay - 1);
            expect(spawnMock).toHaveBeenCalledTimes(index + 1);
            vi.advanceTimersByTime(1);
            expect(spawnMock).toHaveBeenCalledTimes(index + 2);
        }

        expect(prepareSpawn).toHaveBeenCalledTimes(4);

        children[3].emit('exit', 1);
        vi.advanceTimersByTime(10_000);

        expect(spawnMock).toHaveBeenCalledTimes(4);
        expect(monitor.isGitRemoteMonitorRunning()).toBe(false);
    });

    it('stops by closing stdin and killing the child, without respawning', async () => {
        const child = createFakeChild();
        const endSpy = vi.spyOn(child.stdin, 'end');
        spawnMock.mockReturnValue(child);
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });
        monitor.stopGitRemoteMonitor();
        child.emit('exit', 0);
        vi.advanceTimersByTime(10_000);

        expect(endSpy).toHaveBeenCalled();
        expect(child.kill).toHaveBeenCalled();
        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect(monitor.isGitRemoteMonitorRunning()).toBe(false);
    });

    it('does not spawn twice when already running', async () => {
        spawnMock.mockReturnValue(createFakeChild());
        const monitor = await loadMonitor();

        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });
        monitor.startGitRemoteMonitor({ prepareSpawn, onLine });

        expect(spawnMock).toHaveBeenCalledTimes(1);
    });
});
