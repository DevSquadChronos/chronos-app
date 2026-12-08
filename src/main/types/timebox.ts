import type { Timebox, TimeboxAlertKind, TimeboxOnLimit } from '@/contracts/timebox';

export interface CachedTimebox {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    timebox: Timebox;
    trackedSecondsToday: number;
    trackedSecondsAllTime: number;
    fetchedDay: string;
}

export interface ShownTimeboxEntry {
    organizationSlug: string;
    taskId: number;
    kind: TimeboxAlertKind;
    period: string;
    fingerprint: string;
    reported: boolean;
    shownAt: number;
}

export type TimeboxReportOutcome = 'reported' | 'gone' | 'retry' | 'session_expired';

export interface TimeboxCountdown {
    remainingSeconds: number;
    onLimit: TimeboxOnLimit;
}
