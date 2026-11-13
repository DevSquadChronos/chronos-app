import { powerMonitor } from 'electron';
import {
    CLOCK_MONITOR_INTERVAL_MS,
    CLOCK_MONITOR_LATE_FACTOR,
    CLOCK_MONITOR_SUSPEND_GRACE_TICKS,
    CLOCK_RESUME_RESYNC_DELAYS_MS,
    CLOCK_RESYNC_INTERVAL_MS,
    CLOCK_TAMPER_THRESHOLD_MS
} from '@/main/constants/clock';
import { getClockOffsetMs, getLastServerSampleMono, TrustedDate } from './index';
import { notifyClockChanged } from './events';
import { logClockChange } from './log';
import { resyncClock } from './resync';

interface Sample {
    wall: number;
    mono: number;
}

let running = false;
let suspended = false;
let suspendedTicks = 0;
let generation = 0;
let baseline: Sample | null = null;
let tickTimer: ReturnType<typeof setTimeout> | null = null;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;
let resyncing = false;
let lastResyncAttemptMono = 0;

function sample(): Sample {
    return { wall: Date.now(), mono: performance.now() };
}

function unref(timer: ReturnType<typeof setTimeout>): void {
    if (typeof timer === 'object' && timer !== null && 'unref' in timer) timer.unref();
}

function rebaseline(): void {
    baseline = sample();
}

function inspect(now: Sample): void {
    if (baseline === null) return;

    const monoDelta = now.mono - baseline.mono;
    if (monoDelta < 0 || monoDelta > CLOCK_MONITOR_INTERVAL_MS * CLOCK_MONITOR_LATE_FACTOR) return;

    const driftMs = now.wall - baseline.wall - monoDelta;
    if (Math.abs(driftMs) < CLOCK_TAMPER_THRESHOLD_MS) return;

    logClockChange({
        detectedAt: new TrustedDate().toISOString(),
        osAt: new Date(now.wall).toISOString(),
        driftMs: Math.round(driftMs),
        trustedOffsetMs: Math.round(getClockOffsetMs())
    });
    notifyClockChanged();
}

function runResync(): Promise<boolean> {
    if (resyncing) return Promise.resolve(false);

    resyncing = true;
    lastResyncAttemptMono = performance.now();

    return resyncClock()
        .catch(() => false)
        .finally(() => {
            resyncing = false;
        });
}

function resyncIfQuiet(mono: number): void {
    const lastSample = getLastServerSampleMono() ?? -Infinity;
    if (mono - Math.max(lastSample, lastResyncAttemptMono) < CLOCK_RESYNC_INTERVAL_MS) return;

    void runResync();
}

function tick(): void {
    tickTimer = null;

    try {
        if (suspended && ++suspendedTicks >= CLOCK_MONITOR_SUSPEND_GRACE_TICKS) {
            suspended = false;
            rebaseline();
        } else if (!suspended) {
            const now = sample();
            inspect(now);
            baseline = now;
            resyncIfQuiet(now.mono);
        }
    } catch (error) {
        console.error('[clock] monitor tick failed', error);
        baseline = null;
    }

    scheduleTick();
}

function scheduleTick(): void {
    if (!running || tickTimer !== null) return;

    tickTimer = setTimeout(tick, CLOCK_MONITOR_INTERVAL_MS);
    unref(tickTimer);
}

function cancelResumeResync(): void {
    if (resumeTimer === null) return;

    clearTimeout(resumeTimer);
    resumeTimer = null;
}

function scheduleResumeResync(attempt: number): void {
    const delay = CLOCK_RESUME_RESYNC_DELAYS_MS[attempt];
    if (delay === undefined) return;

    const owner = generation;
    resumeTimer = setTimeout(() => {
        resumeTimer = null;
        void runResync().then((reached) => {
            if (!reached && running && owner === generation && resumeTimer === null) {
                scheduleResumeResync(attempt + 1);
            }
        });
    }, delay);
    unref(resumeTimer);
}

function onSuspend(): void {
    suspended = true;
    suspendedTicks = 0;
    baseline = null;
    cancelResumeResync();
}

function onResume(): void {
    suspended = false;
    rebaseline();
    cancelResumeResync();
    scheduleResumeResync(0);
}

function onLockChange(): void {
    if (!suspended) rebaseline();
}

export function startClockMonitor(): void {
    if (running) return;

    running = true;
    suspended = false;
    generation += 1;
    lastResyncAttemptMono = performance.now();
    rebaseline();

    powerMonitor.on('suspend', onSuspend);
    powerMonitor.on('resume', onResume);
    powerMonitor.on('lock-screen', onLockChange);
    powerMonitor.on('unlock-screen', onLockChange);

    scheduleTick();
}

export function stopClockMonitor(): void {
    if (!running) return;

    running = false;
    generation += 1;
    baseline = null;

    if (tickTimer !== null) {
        clearTimeout(tickTimer);
        tickTimer = null;
    }
    cancelResumeResync();

    powerMonitor.removeListener('suspend', onSuspend);
    powerMonitor.removeListener('resume', onResume);
    powerMonitor.removeListener('lock-screen', onLockChange);
    powerMonitor.removeListener('unlock-screen', onLockChange);
}
