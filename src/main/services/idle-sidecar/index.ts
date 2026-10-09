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

interface MinWindow {
    mouseIdleMs: number;
    keyboardIdleMs: number;
}

type Sidecar = ChildProcessByStdio<null, Readable, Readable>;

const MAX_RESPAWN_ATTEMPTS = 3;
const RESPAWN_BACKOFF_MS = [1_000, 2_000, 4_000];

let child: Sidecar | null = null;
let idleWatchWindow: MinWindow | null = null;
let activitySampleWindow: MinWindow | null = null;
let sidecarFailed = false;
let failureReported = false;
let stopped = true;
let respawnAttempts = 0;
let respawnTimer: ReturnType<typeof setTimeout> | null = null;

export function sidecarBinaryPath(): string {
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

function resetWindows(): void {
    idleWatchWindow = null;
    activitySampleWindow = null;
}

function trackMin(
    window: MinWindow | null,
    mouseIdleMs: number,
    keyboardIdleMs: number
): MinWindow {
    if (!window) return { mouseIdleMs, keyboardIdleMs };

    return {
        mouseIdleMs: Math.min(window.mouseIdleMs, mouseIdleMs),
        keyboardIdleMs: Math.min(window.keyboardIdleMs, keyboardIdleMs)
    };
}

function handleLine(line: string): void {
    try {
        const parsed = JSON.parse(line) as { mouseIdleMs?: unknown; keyboardIdleMs?: unknown };

        if (typeof parsed.mouseIdleMs !== 'number' || typeof parsed.keyboardIdleMs !== 'number')
            return;

        idleWatchWindow = trackMin(idleWatchWindow, parsed.mouseIdleMs, parsed.keyboardIdleMs);
        activitySampleWindow = trackMin(
            activitySampleWindow,
            parsed.mouseIdleMs,
            parsed.keyboardIdleMs
        );
        sidecarFailed = false;
        failureReported = false;
        respawnAttempts = 0;
    } catch {}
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
        spawned = spawn(sidecarBinaryPath(), [], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
        sidecarFailed = true;
        resetWindows();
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
        resetWindows();
        reportFailure(error);
        scheduleRespawn();
    });

    spawned.on('exit', () => {
        if (child !== spawned) return;

        child = null;
        sidecarFailed = true;
        resetWindows();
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
    resetWindows();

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

function fallbackSignal(): IdleSignal {
    const combinedMs = readCombinedIdleMs();

    return { mouseIdleMs: combinedMs, keyboardIdleMs: combinedMs, source: 'fallback' };
}

export function consumeIdleWatchSignal(): IdleSignal {
    if (!sidecarFailed && idleWatchWindow) {
        const signal: IdleSignal = { ...idleWatchWindow, source: 'sidecar' };

        idleWatchWindow = null;

        return signal;
    }

    return fallbackSignal();
}

export function consumeActivitySampleSignal(): IdleSignal {
    if (!sidecarFailed && activitySampleWindow) {
        const signal: IdleSignal = { ...activitySampleWindow, source: 'sidecar' };

        activitySampleWindow = null;

        return signal;
    }

    return fallbackSignal();
}
