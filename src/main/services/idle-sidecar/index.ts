import { spawn } from 'node:child_process';
import type { ChildProcessByStdio } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { app, powerMonitor } from 'electron';
import type { MeetingApp } from '@/contracts/activity';
import {
    classifyMeetingMinute,
    createMeetingTally,
    parseMeetingApps,
    recordMeetingPoll
} from '@/main/services/meeting';
import type { MeetingTally } from '@/main/services/meeting';
import type { ActivitySample } from '@/main/types/suspicious-activity';

export interface IdleSignal {
    mouseIdleMs: number;
    keyboardIdleMs: number;
    source: 'sidecar' | 'fallback';
}

export interface EventCounts {
    keystrokes: number;
    mouseMovements: number;
}

interface MinWindow {
    mouseIdleMs: number;
    keyboardIdleMs: number;
}

export type IdleSidecarOwner = 'idle-watch' | 'track-reminder';

interface SampleCounters {
    keystrokes: number;
    clicks: number;
    mouseMovements: number;
}

type Sidecar = ChildProcessByStdio<null, Readable, Readable>;
type SampleListener = (sample: ActivitySample) => void;

const MAX_RESPAWN_ATTEMPTS = 3;
const RESPAWN_BACKOFF_MS = [1_000, 2_000, 4_000];

let child: Sidecar | null = null;
let idleWatchWindow: MinWindow | null = null;
let activitySampleWindow: MinWindow | null = null;
let trackReminderWindow: MinWindow | null = null;
const owners = new Set<IdleSidecarOwner>();
let lastCounters: EventCounts | null = null;
let meetingTally: MeetingTally = createMeetingTally();
let currentMeetingApps: MeetingApp[] = [];
let pendingCounts: EventCounts | null = null;
let lastSampleCounters: SampleCounters | null = null;
let sampleListener: SampleListener | null = null;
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
    if (failureReported) {
        return;
    }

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
    trackReminderWindow = null;
    lastCounters = null;
    lastSampleCounters = null;
    meetingTally = createMeetingTally();
    currentMeetingApps = [];
}

function resetOwnerWindows(owner: IdleSidecarOwner): void {
    if (owner === 'track-reminder') {
        trackReminderWindow = null;

        return;
    }

    idleWatchWindow = null;
    activitySampleWindow = null;
}

function trackMin(
    window: MinWindow | null,
    mouseIdleMs: number,
    keyboardIdleMs: number
): MinWindow {
    if (!window) {
        return { mouseIdleMs, keyboardIdleMs };
    }

    return {
        mouseIdleMs: Math.min(window.mouseIdleMs, mouseIdleMs),
        keyboardIdleMs: Math.min(window.keyboardIdleMs, keyboardIdleMs)
    };
}

function countSince(previous: number | undefined, current: number): number {
    return previous === undefined ? 0 : Math.max(0, current - previous);
}

function trackCounts(keystrokes: unknown, mouseMovements: unknown): void {
    if (typeof keystrokes !== 'number' || typeof mouseMovements !== 'number') {
        return;
    }

    pendingCounts = {
        keystrokes:
            (pendingCounts?.keystrokes ?? 0) + countSince(lastCounters?.keystrokes, keystrokes),
        mouseMovements:
            (pendingCounts?.mouseMovements ?? 0) +
            countSince(lastCounters?.mouseMovements, mouseMovements)
    };
    lastCounters = { keystrokes, mouseMovements };
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function emitSample(parsed: Record<string, unknown>): void {
    const { keystrokes, clicks, mouseMovements, pointerX, pointerY } = parsed;

    if (
        !isFiniteNumber(keystrokes) ||
        !isFiniteNumber(clicks) ||
        !isFiniteNumber(mouseMovements) ||
        !isFiniteNumber(pointerX) ||
        !isFiniteNumber(pointerY)
    ) {
        return;
    }

    const previous = lastSampleCounters;

    lastSampleCounters = { keystrokes, clicks, mouseMovements };
    sampleListener?.({
        at: Date.now(),
        pointerX,
        pointerY,
        keystrokes: countSince(previous?.keystrokes, keystrokes),
        clicks: countSince(previous?.clicks, clicks),
        mouseMovements: countSince(previous?.mouseMovements, mouseMovements)
    });
}

export function onActivitySample(listener: SampleListener): () => void {
    sampleListener = listener;

    return () => {
        if (sampleListener === listener) {
            sampleListener = null;
        }
    };
}

function handleLine(line: string): void {
    try {
        const parsed = JSON.parse(line) as Record<string, unknown>;

        if (typeof parsed.mouseIdleMs !== 'number' || typeof parsed.keyboardIdleMs !== 'number') {
            return;
        }

        idleWatchWindow = trackMin(idleWatchWindow, parsed.mouseIdleMs, parsed.keyboardIdleMs);
        activitySampleWindow = trackMin(
            activitySampleWindow,
            parsed.mouseIdleMs,
            parsed.keyboardIdleMs
        );
        trackReminderWindow = trackMin(
            trackReminderWindow,
            parsed.mouseIdleMs,
            parsed.keyboardIdleMs
        );
        trackCounts(parsed.keystrokes, parsed.mouseMovements);
        currentMeetingApps = parseMeetingApps(parsed.meetingApps);
        recordMeetingPoll(meetingTally, currentMeetingApps);
        sidecarFailed = false;
        failureReported = false;
        respawnAttempts = 0;
        emitSample(parsed);
    } catch {}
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
        if (child !== spawned) {
            return;
        }

        child = null;
        sidecarFailed = true;
        resetWindows();
        reportFailure(error);
        scheduleRespawn();
    });

    spawned.on('exit', () => {
        if (child !== spawned) {
            return;
        }

        child = null;
        sidecarFailed = true;
        resetWindows();
        reportFailure(new Error('ChronosActivityTracker sidecar exited unexpectedly'));
        scheduleRespawn();
    });
}

export function startIdleSidecar(owner: IdleSidecarOwner = 'idle-watch'): void {
    owners.add(owner);

    if (child !== null || respawnTimer !== null) {
        resetOwnerWindows(owner);

        return;
    }

    stopped = false;
    sidecarFailed = false;
    failureReported = false;
    respawnAttempts = 0;
    resetWindows();

    spawnSidecar();
}

export function stopIdleSidecar(owner: IdleSidecarOwner = 'idle-watch'): void {
    owners.delete(owner);

    if (owners.size > 0) {
        return;
    }

    stopped = true;
    clearRespawnTimer();

    if (!child) {
        return;
    }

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

export function consumeTrackReminderSignal(): IdleSignal {
    if (!sidecarFailed && trackReminderWindow) {
        const signal: IdleSignal = { ...trackReminderWindow, source: 'sidecar' };

        trackReminderWindow = null;

        return signal;
    }

    return fallbackSignal();
}

export function consumeEventCounts(): EventCounts | null {
    const counts = pendingCounts;

    pendingCounts = null;

    return counts;
}

export function consumeMeetingApp(): MeetingApp | null {
    const tally = meetingTally;

    meetingTally = createMeetingTally();

    return sidecarFailed ? null : classifyMeetingMinute(tally);
}

export function isInMeeting(): boolean {
    return !sidecarFailed && currentMeetingApps.length > 0;
}
