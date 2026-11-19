import { spawn } from 'node:child_process';
import type { ChildProcessByStdio } from 'node:child_process';
import { homedir } from 'node:os';
import { posix } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { sidecarBinaryPath } from '@/main/services/idle-sidecar';
import type { GitSidecarLine } from '@/main/types/git-remotes';

type GitSidecar = ChildProcessByStdio<Writable, Readable, Readable>;

export interface GitRemoteMonitorHandlers {
    prepareSpawn: () => string[];
    onLine: (line: GitSidecarLine) => void;
}

const MAX_RESPAWN_ATTEMPTS = 3;
const RESPAWN_BACKOFF_MS = [1_000, 2_000, 4_000];
const CONFIG_PATH = /\/\.git\/(?:modules\/.+\/)?config$/;

const absolutePath = z.string().min(1).max(4096).startsWith('/');

const sidecarGitLineSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('ready') }),
    z.object({ type: z.literal('config'), path: absolutePath, scan: z.boolean() }),
    z.object({ type: z.literal('scan-done'), root: absolutePath }),
    z.object({ type: z.literal('reset'), reason: z.enum(['dropped', 'root-changed']) })
]);

let child: GitSidecar | null = null;
let handlers: GitRemoteMonitorHandlers | null = null;
let stopped = true;
let respawnAttempts = 0;
let respawnTimer: ReturnType<typeof setTimeout> | null = null;

export function isAllowedConfigPath(path: string, home = homedir()): boolean {
    return posix.normalize(path) === path && path.startsWith(`${home}/`) && CONFIG_PATH.test(path);
}

function toLine(raw: string): GitSidecarLine | null {
    let json: unknown;

    try {
        json = JSON.parse(raw);
    } catch {
        return null;
    }

    const parsed = sidecarGitLineSchema.safeParse(json);

    if (!parsed.success) {
        return null;
    }

    if (parsed.data.type === 'config' && !isAllowedConfigPath(parsed.data.path)) {
        return null;
    }

    return parsed.data;
}

function handleLine(raw: string): void {
    const line = toLine(raw);

    if (!line) {
        console.error('[git-remotes-monitor] invalid line from sidecar, dropped');

        return;
    }

    respawnAttempts = 0;
    handlers?.onLine(line);
}

function clearRespawnTimer(): void {
    if (respawnTimer === null) {
        return;
    }

    clearTimeout(respawnTimer);
    respawnTimer = null;
}

function scheduleRespawn(): void {
    if (stopped) {
        return;
    }

    if (respawnAttempts >= MAX_RESPAWN_ATTEMPTS) {
        stopped = true;
        console.error(
            `[git-remotes-monitor] gave up respawning after ${MAX_RESPAWN_ATTEMPTS} attempts — next heartbeat reconcile retries`
        );

        return;
    }

    const delay = RESPAWN_BACKOFF_MS[Math.min(respawnAttempts, RESPAWN_BACKOFF_MS.length - 1)];

    respawnAttempts += 1;
    respawnTimer = setTimeout(() => {
        respawnTimer = null;
        spawnSidecar();
    }, delay);
}

function handleUnexpectedEnd(spawned: GitSidecar, reason: unknown): void {
    if (child !== spawned) {
        return;
    }

    child = null;
    console.error('[git-remotes-monitor] sidecar stopped unexpectedly', reason);
    scheduleRespawn();
}

function spawnSidecar(): void {
    if (!handlers) {
        return;
    }

    let spawned: GitSidecar;

    try {
        spawned = spawn(sidecarBinaryPath(), ['git', ...handlers.prepareSpawn()], {
            stdio: ['pipe', 'pipe', 'pipe']
        });
    } catch (error) {
        console.error('[git-remotes-monitor] failed to spawn sidecar', error);
        scheduleRespawn();

        return;
    }

    child = spawned;

    createInterface({ input: spawned.stdout }).on('line', handleLine);
    spawned.stdin.on('error', () => undefined);
    spawned.on('error', (error) => handleUnexpectedEnd(spawned, error));
    spawned.on('exit', (code) => handleUnexpectedEnd(spawned, `exit code ${code}`));
}

export function isGitRemoteMonitorRunning(): boolean {
    return !stopped;
}

export function startGitRemoteMonitor(next: GitRemoteMonitorHandlers): void {
    handlers = next;

    if (!stopped) {
        return;
    }

    stopped = false;
    respawnAttempts = 0;
    spawnSidecar();
}

export function stopGitRemoteMonitor(): void {
    stopped = true;
    handlers = null;
    clearRespawnTimer();

    if (!child) {
        return;
    }

    const current = child;

    child = null;
    current.stdin.end();
    current.kill();
}
