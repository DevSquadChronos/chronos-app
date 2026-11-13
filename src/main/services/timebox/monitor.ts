import { TIMEBOX_ALERT_KIND } from '@/contracts/timebox';
import type { TimeboxAlert, TimeboxAlertKind } from '@/contracts/timebox';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { localDayKey } from '@/helpers/relative-day';
import { TIMEBOX_WARNING_MS, timeboxLeftMs, timeboxUsedMs } from '@/helpers/timebox';
import { getSnapshot } from '@/main/services/tracking';
import { hasDailyBase } from '@/main/services/tracking/daily-elapsed';
import type { CachedTimebox, TimeboxReportOutcome } from '@/main/types/timebox';
import { getCachedTimebox, isFreshForToday } from './cache';
import { hasShown, listUnreported, markReported, recordShown } from './shown-store';
import type { ShownTimeboxKey } from './shown-store';

export interface TimeboxMonitorDeps {
    notify: (alert: TimeboxAlert) => void;
    emitAlert: (alert: TimeboxAlert) => void;
    pause: () => boolean;
    report: (
        organizationSlug: string,
        taskId: number,
        kind: TimeboxAlertKind
    ) => Promise<TimeboxReportOutcome>;
}

const DAY_ROLLOVER_MS = 5_000;
// Node turns any longer setTimeout delay into 1 ms, which would spin the monitor.
const MAX_TIMEOUT_MS = 2_147_483_647;

let deps: TimeboxMonitorDeps | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let fired = new Set<string>();

function firedId(key: ShownTimeboxKey): string {
    return [key.organizationSlug, key.taskId, key.kind, key.period, key.fingerprint].join('|');
}

function clearTimer(): void {
    if (!timer) {
        return;
    }

    clearTimeout(timer);
    timer = null;
}

function msUntilNextDay(now: number): number {
    const next = new Date(now);

    next.setHours(24, 0, 0, 0);

    return next.getTime() - now;
}

function todayMsFor(snapshot: TrackingSnapshot, entry: CachedTimebox, fresh: boolean): number {
    const sessionMs =
        snapshot.durationMs +
        (snapshot.runningSince === null ? 0 : Math.max(0, Date.now() - snapshot.runningSince));
    const baselineMs = hasDailyBase(entry.taskId)
        ? snapshot.dailyBaselineMs
        : Math.max(0, (fresh ? entry.trackedSecondsToday * 1000 : 0) - snapshot.durationMs);

    return baselineMs + sessionMs;
}

function keyFor(entry: CachedTimebox, kind: TimeboxAlertKind, today: string): ShownTimeboxKey {
    const { limitSeconds, counts, onLimit, warnBeforeLimit } = entry.timebox;

    return {
        organizationSlug: entry.organizationSlug,
        taskId: entry.taskId,
        kind,
        period: counts === 'today' ? today : 'all',
        fingerprint: `${limitSeconds}|${counts}|${onLimit}|${warnBeforeLimit}`
    };
}

async function report(key: ShownTimeboxKey): Promise<void> {
    if (!deps) {
        return;
    }

    try {
        const outcome = await deps.report(key.organizationSlug, key.taskId, key.kind);

        if (outcome === 'reported' || outcome === 'gone') {
            markReported(key);
        } else {
            console.info('[timebox] report pending', key.kind, `task=${key.taskId}`, outcome);
        }
    } catch (error) {
        console.error(
            '[timebox] report failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }
}

function fire(
    entry: CachedTimebox,
    snapshot: TrackingSnapshot,
    kind: TimeboxAlertKind,
    today: string
): void {
    if (!deps) {
        return;
    }

    const key = keyFor(entry, kind, today);
    const pauses =
        kind === TIMEBOX_ALERT_KIND.LIMIT && entry.timebox.onLimit === 'notify_and_pause';

    fired.add(firedId(key));
    recordShown(key);

    if (kind === TIMEBOX_ALERT_KIND.LIMIT && entry.timebox.warnBeforeLimit) {
        const warningKey = keyFor(entry, TIMEBOX_ALERT_KIND.WARNING, today);

        if (!hasShown(warningKey)) {
            fired.add(firedId(warningKey));
            recordShown(warningKey);
            markReported(warningKey);
        }
    }

    const paused = pauses ? deps.pause() : false;
    const alert: TimeboxAlert = {
        organizationSlug: entry.organizationSlug,
        taskId: entry.taskId,
        taskTitle: snapshot.task.title,
        kind,
        limitSeconds: entry.timebox.limitSeconds,
        paused
    };

    console.info('[timebox] fired', kind, `task=${entry.taskId}`);
    deps.notify(alert);
    deps.emitAlert(alert);
    void report(key);
}

function evaluate(): void {
    clearTimer();

    if (!deps) {
        return;
    }

    const snapshot = getSnapshot();

    if (!snapshot || snapshot.status !== TRACKING_STATUS.RUNNING) {
        return;
    }

    const entry = getCachedTimebox(snapshot.organizationSlug, snapshot.task.id);

    if (!entry) {
        return;
    }

    const now = Date.now();
    const today = localDayKey(new Date(now));
    const fresh = isFreshForToday(entry, today);
    const { timebox } = entry;
    const serverFlagsApply = timebox.counts === 'all_time' || fresh;
    const shown = (kind: TimeboxAlertKind): boolean =>
        (serverFlagsApply &&
            (kind === TIMEBOX_ALERT_KIND.WARNING ? timebox.warningSent : timebox.limitSent)) ||
        fired.has(firedId(keyFor(entry, kind, today))) ||
        hasShown(keyFor(entry, kind, today));

    const usedMs = timeboxUsedMs(timebox, {
        todayMs: todayMsFor(snapshot, entry, fresh),
        trackedSecondsToday: fresh ? entry.trackedSecondsToday : 0,
        trackedSecondsAllTime: entry.trackedSecondsAllTime
    });
    const leftMs = timeboxLeftMs(timebox, usedMs);
    const warningDue = timebox.warnBeforeLimit && !shown(TIMEBOX_ALERT_KIND.WARNING);
    const limitDue = !shown(TIMEBOX_ALERT_KIND.LIMIT);

    const dueKind =
        limitDue && leftMs <= 0
            ? TIMEBOX_ALERT_KIND.LIMIT
            : warningDue && leftMs <= TIMEBOX_WARNING_MS
              ? TIMEBOX_ALERT_KIND.WARNING
              : null;

    if (dueKind) {
        fire(entry, snapshot, dueKind, today);
        evaluate();

        return;
    }

    const dueInMs = warningDue ? leftMs - TIMEBOX_WARNING_MS : limitDue ? leftMs : null;
    const nextDayInMs = timebox.counts === 'today' ? msUntilNextDay(now) + DAY_ROLLOVER_MS : null;
    const delays = [dueInMs, nextDayInMs].filter((delay) => delay !== null);

    if (delays.length === 0) {
        return;
    }

    timer = setTimeout(evaluate, Math.max(0, Math.min(MAX_TIMEOUT_MS, ...delays)));
}

export function configureTimeboxMonitor(next: TimeboxMonitorDeps): void {
    deps = next;
}

export function reevaluate(): void {
    evaluate();
}

export async function retryReports(): Promise<void> {
    for (const entry of listUnreported()) {
        await report(entry);
    }
}

export function forgetFiredForTask(organizationSlug: string, taskId: number): void {
    const prefix = `${organizationSlug}|${taskId}|`;

    fired = new Set([...fired].filter((id) => !id.startsWith(prefix)));
}

export function stopTimeboxMonitor(): void {
    clearTimer();
    fired = new Set();
}
