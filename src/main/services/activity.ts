import { powerMonitor } from 'electron';

const SAMPLE_INTERVAL_MS = 60_000;
const ACTIVE_THRESHOLD_SECONDS = 60;

let activeMinutes = 0;
let sampledMinutes = 0;
let lastSampleMono: number | null = null;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
let readFailureReported = false;

function clearCounters(): void {
    activeMinutes = 0;
    sampledMinutes = 0;
    lastSampleMono = null;
}

function elapsedMinutes(now: number): number {
    if (lastSampleMono === null) return 1;

    return Math.max(1, Math.round((now - lastSampleMono) / SAMPLE_INTERVAL_MS));
}

function sample(): void {
    const now = performance.now();

    sampledMinutes += elapsedMinutes(now);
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

    if (idleSeconds < ACTIVE_THRESHOLD_SECONDS) activeMinutes += 1;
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
    if (sampledMinutes === 0) return null;

    const percent = Math.round((activeMinutes / sampledMinutes) * 100);

    activeMinutes = 0;
    sampledMinutes = 0;
    lastSampleMono = performance.now();

    return percent;
}
