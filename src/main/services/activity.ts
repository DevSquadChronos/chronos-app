import { powerMonitor } from 'electron';

const SAMPLE_INTERVAL_MS = 10_000;
const ACTIVE_THRESHOLD_SECONDS = SAMPLE_INTERVAL_MS / 1000;

let activeSamples = 0;
let sampledSamples = 0;
let lastSampleMono: number | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
let readFailureReported = false;

function clearCounters(): void {
    activeSamples = 0;
    sampledSamples = 0;
    lastSampleMono = null;
}

function elapsedSamples(now: number): number {
    if (lastSampleMono === null) return 1;

    return Math.max(1, Math.round((now - lastSampleMono) / SAMPLE_INTERVAL_MS));
}

function sample(): void {
    const now = performance.now();

    sampledSamples += elapsedSamples(now);
    lastSampleMono = now;

    let idleSeconds: number;

    try {
        idleSeconds = powerMonitor.getSystemIdleTime();
    } catch (error) {
        if (!readFailureReported) {
            readFailureReported = true;
            console.error('[activity] failed to read system idle time', error);
        }

        return;
    }

    readFailureReported = false;

    if (idleSeconds < ACTIVE_THRESHOLD_SECONDS) activeSamples += 1;
}

export function startActivitySampling(): void {
    stopActivitySampling();

    lastSampleMono = performance.now();
    sampleTimer = setInterval(sample, SAMPLE_INTERVAL_MS);
}

export function stopActivitySampling(): void {
    if (sampleTimer !== null) {
        clearInterval(sampleTimer);
        sampleTimer = null;
    }

    clearCounters();
    readFailureReported = false;
}

export function takeIntervalActivity(): number | null {
    if (sampledSamples === 0) return null;

    const percent = Math.round((activeSamples / sampledSamples) * 100);

    activeSamples = 0;
    sampledSamples = 0;
    lastSampleMono = performance.now();

    return percent;
}
