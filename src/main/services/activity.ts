import type { MeetingApp } from '@/contracts/activity';
import {
    consumeActivitySampleSignal,
    consumeEventCounts,
    consumeMeetingApp
} from '@/main/services/idle-sidecar';

const SAMPLE_INTERVAL_MS = 10_000;
const ACTIVE_THRESHOLD_MS = SAMPLE_INTERVAL_MS;
const MAX_EVENT_COUNT = 1_000_000;

export interface IntervalActivity {
    mousePercent: number;
    keyboardPercent: number;
    keystrokes: number | null;
    mouseMovements: number | null;
    meetingApp: MeetingApp | null;
}

let mouseActiveSamples = 0;
let keyboardActiveSamples = 0;
let sampledSamples = 0;
let lastSampleMono: number | null = null;
let intervalStartMono: number | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;

function clearCounters(): void {
    mouseActiveSamples = 0;
    keyboardActiveSamples = 0;
    sampledSamples = 0;
    lastSampleMono = null;
    intervalStartMono = null;
}

function elapsedSamples(now: number): number {
    if (lastSampleMono === null) {
        return 1;
    }

    return Math.max(1, Math.round((now - lastSampleMono) / SAMPLE_INTERVAL_MS));
}

function sample(): void {
    const now = performance.now();

    sampledSamples += elapsedSamples(now);
    lastSampleMono = now;

    const { mouseIdleMs, keyboardIdleMs } = consumeActivitySampleSignal();

    if (mouseIdleMs < ACTIVE_THRESHOLD_MS) {
        mouseActiveSamples += 1;
    }

    if (keyboardIdleMs < ACTIVE_THRESHOLD_MS) {
        keyboardActiveSamples += 1;
    }
}

export function startActivitySampling(): void {
    stopActivitySampling();

    lastSampleMono = performance.now();
    intervalStartMono = lastSampleMono;
    consumeEventCounts();
    consumeMeetingApp();
    sampleTimer = setInterval(sample, SAMPLE_INTERVAL_MS);
}

export function stopActivitySampling(): void {
    if (sampleTimer !== null) {
        clearInterval(sampleTimer);
        sampleTimer = null;
    }

    clearCounters();
}

export function hasFullSample(): boolean {
    return (
        intervalStartMono !== null && performance.now() - intervalStartMono >= SAMPLE_INTERVAL_MS
    );
}

export function takeIntervalActivity(): IntervalActivity | null {
    const counts = consumeEventCounts();
    const meetingApp = consumeMeetingApp();

    if (sampledSamples === 0) {
        return null;
    }

    const mousePercent = Math.round((mouseActiveSamples / sampledSamples) * 100);
    const keyboardPercent = Math.round((keyboardActiveSamples / sampledSamples) * 100);

    mouseActiveSamples = 0;
    keyboardActiveSamples = 0;
    sampledSamples = 0;
    lastSampleMono = performance.now();
    intervalStartMono = lastSampleMono;

    return {
        mousePercent,
        keyboardPercent,
        keystrokes: counts && Math.min(counts.keystrokes, MAX_EVENT_COUNT),
        mouseMovements: counts && Math.min(counts.mouseMovements, MAX_EVENT_COUNT),
        meetingApp
    };
}
