import { app, powerMonitor } from 'electron';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import type { Readable } from 'node:stream';

export interface IdleSignal {
    mouseIdleMs: number;
    keyboardIdleMs: number;
    source: 'sidecar' | 'fallback';
}

type Sidecar = ChildProcessByStdio<null, Readable, Readable>;

const MAX_RESPAWN_ATTEMPTS = 3;
const RESPAWN_BACKOFF_MS = [1_000, 2_000, 4_000];

let child: Sidecar | null = null;
let latest: { mouseIdleMs: number; keyboardIdleMs: number } | null = null;
let sidecarFailed = false;
let failureReported = false;
let stopped = true;
let respawnAttempts = 0;
let respawnTimer: ReturnType<typeof setTimeout> | null = null;

function binaryPath(): string {
    if (app.isPackaged) {
        return join(process.resourcesPath, 'sidecar', 'ChronosActivityTracker');
    }

    return resolve(
        __dirname,
        '..',
        'sidecar',
        'ChronosActivityTracker',
        'target',
        'release',
        'ChronosActivityTracker'
    );
}

function reportFailure(error: unknown): void {
    if (failureReported) return;

    failureReported = true;
    console.error('[idle-sidecar] falling back to combined idle signal', error);
}

function reportGivenUp(): void {
    console.error(
        `[idle-sidecar] gave up respawning after ${MAX_RESPAWN_ATTEMPTS} attempts — staying on the combined idle signal for this session`
    );
}

function handleLine(line: string): void {
    try {
        const parsed = JSON.parse(line) as { mouseIdleMs?: unknown; keyboardIdleMs?: unknown };

        if (typeof parsed.mouseIdleMs !== 'number' || typeof parsed.keyboardIdleMs !== 'number')
            return;

        latest = { mouseIdleMs: parsed.mouseIdleMs, keyboardIdleMs: parsed.keyboardIdleMs };
        sidecarFailed = false;
        failureReported = false;
        respawnAttempts = 0;
    } catch {
        // malformed/partial line — treat as a missed poll tick, keep the last known value
    }
}

function clearRespawnTimer(): void {
    if (respawnTimer === null) return;

    clearTimeout(respawnTimer);
    respawnTimer = null;
}

function scheduleRespawn(): void {
    if (stopped) return;

    if (respawnAttempts >= MAX_RESPAWN_ATTEMPTS) {
        reportGivenUp();
        return;
    }

    const delay = RESPAWN_BACKOFF_MS[Math.min(respawnAttempts, RESPAWN_BACKOFF_MS.length - 1)];

    respawnAttempts += 1;
    respawnTimer = setTimeout(() => {
        respawnTimer = null;
        spawnSidecar();
    }, delay);
}

function spawnSidecar(): void {
    let spawned: Sidecar;

    try {
        spawned = spawn(binaryPath(), [], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
        sidecarFailed = true;
        reportFailure(error);
        scheduleRespawn();
        return;
    }

    child = spawned;

    createInterface({ input: spawned.stdout }).on('line', handleLine);

    spawned.on('error', (error) => {
        if (child !== spawned) return;

        child = null;
        sidecarFailed = true;
        reportFailure(error);
        scheduleRespawn();
    });

    spawned.on('exit', () => {
        if (child !== spawned) return;

        child = null;
        sidecarFailed = true;
        reportFailure(new Error('ChronosActivityTracker sidecar exited unexpectedly'));
        scheduleRespawn();
    });
}

export function startIdleSidecar(): void {
    stopIdleSidecar();

    stopped = false;
    sidecarFailed = false;
    failureReported = false;
    respawnAttempts = 0;
    latest = null;

    spawnSidecar();
}

export function stopIdleSidecar(): void {
    stopped = true;
    clearRespawnTimer();

    if (!child) return;

    const current = child;

    child = null;
    current.kill();
}

function readCombinedIdleMs(): number {
    try {
        return powerMonitor.getSystemIdleTime() * 1000;
    } catch (error) {
        reportFailure(error);
        return 0;
    }
}

export function getIdleSignal(): IdleSignal {
    if (!sidecarFailed && latest) {
        return { ...latest, source: 'sidecar' };
    }

    const combinedMs = readCombinedIdleMs();

    return { mouseIdleMs: combinedMs, keyboardIdleMs: combinedMs, source: 'fallback' };
}
