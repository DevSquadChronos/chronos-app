import type { TimelineEntry } from '@/contracts/time-entries';
import { startOfDay } from '@/helpers/periods';
import { TrustedDate } from '@/main/services/clock';
import { readSession } from '@/main/services/storage';
import type { AwaitingRecordSession, TrackingSession } from '@/main/types/models';
import { localTimelineEntries } from './timeline';
import { getTracking, listAwaitingRecordToday, listClosedUnsyncedToday } from './index';

export function localEntriesToday(organizationSlug: string): TimelineEntry[] {
    const stored = readSession();

    if (!stored) {
        return [];
    }

    let closed: (TrackingSession | AwaitingRecordSession)[] = [];

    try {
        closed = [
            ...listClosedUnsyncedToday(stored.userId, organizationSlug),
            ...listAwaitingRecordToday(stored.userId, organizationSlug)
        ];
    } catch (error) {
        console.error('[time-entries]', 'could not read local sessions', error);
    }

    const live = getTracking();

    return localTimelineEntries({
        closed,
        live: live && live.organizationSlug === organizationSlug ? live : null,
        dayStart: startOfDay(new TrustedDate()).getTime()
    });
}
