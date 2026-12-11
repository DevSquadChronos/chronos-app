import type { TrackingSnapshot } from '@/contracts/tracking';
import { localDayKey } from '@/helpers/relative-day';
import { timeboxUsedMs } from '@/helpers/timebox';
import { TrustedDate } from '@/main/services/clock';
import { hasDailyBase } from '@/main/services/tracking/daily-elapsed';
import type { CachedTimebox, TimeboxCountdown } from '@/main/types/timebox';
import { getCachedTimebox, isFreshForToday } from './cache';

export function todayMsFor(
    snapshot: TrackingSnapshot,
    entry: CachedTimebox,
    fresh: boolean,
    now: number = new TrustedDate().now()
): number {
    const sessionMs =
        snapshot.durationMs +
        (snapshot.runningSince === null ? 0 : Math.max(0, now - snapshot.runningSince));
    const baselineMs = hasDailyBase(entry.taskId)
        ? snapshot.dailyBaselineMs
        : Math.max(0, (fresh ? entry.trackedSecondsToday * 1000 : 0) - snapshot.durationMs);

    return baselineMs + sessionMs;
}

export function timeboxCountdown(
    snapshot: TrackingSnapshot | null,
    now: number = new TrustedDate().now()
): TimeboxCountdown | null {
    if (!snapshot) {
        return null;
    }

    const entry = getCachedTimebox(snapshot.organizationSlug, snapshot.task.id);

    if (!entry) {
        return null;
    }

    const fresh = isFreshForToday(entry, localDayKey(new Date(now)));
    const usedMs = timeboxUsedMs(entry.timebox, {
        todayMs: todayMsFor(snapshot, entry, fresh, now),
        trackedSecondsToday: fresh ? entry.trackedSecondsToday : 0,
        trackedSecondsAllTime: entry.trackedSecondsAllTime
    });

    return {
        remainingSeconds: entry.timebox.limitSeconds - Math.floor(usedMs / 1000),
        onLimit: entry.timebox.onLimit
    };
}
