import { z } from 'zod';
import type { TrackReminderSettings } from '@/contracts/track-reminder';
import { HTTP_STATUS } from '@/main/constants/http-status';
import {
    MAX_FIRST_REMINDER_MINUTES,
    MIN_FIRST_REMINDER_MINUTES
} from '@/main/constants/track-reminder';
import { api } from '@/main/services/api';
import { readSession } from '@/main/services/storage';
import { readPendingPreferences, writePendingPreferences } from './pending';
import { getTrackReminderSettings, replaceTrackReminderSettings } from './settings';

const PATH = '/api/auth/preferences';

const responseSchema = z.object({
    track_reminder: z.object({
        enabled: z.boolean(),
        first_reminder_minutes: z
            .number()
            .int()
            .min(MIN_FIRST_REMINDER_MINUTES)
            .max(MAX_FIRST_REMINDER_MINUTES)
    })
});

export type SavePreferenceOutcome = 'saved' | 'queued' | 'rejected';

type RemoteResult =
    | { kind: 'settings'; settings: TrackReminderSettings }
    | { kind: 'rejected' }
    | { kind: 'unavailable' };

let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task, task);

    chain = next.catch(() => undefined);

    return next;
}

function toBody(patch: Partial<TrackReminderSettings>) {
    const trackReminder: { enabled?: boolean; first_reminder_minutes?: number } = {};

    if (patch.enabled !== undefined) {
        trackReminder.enabled = patch.enabled;
    }

    if (patch.firstReminderMinutes !== undefined) {
        trackReminder.first_reminder_minutes = patch.firstReminderMinutes;
    }

    return { track_reminder: trackReminder };
}

function toSettings(data: unknown): TrackReminderSettings | null {
    const parsed = responseSchema.safeParse(data);

    if (!parsed.success) {
        return null;
    }

    const { enabled, first_reminder_minutes } = parsed.data.track_reminder;

    return { enabled, firstReminderMinutes: first_reminder_minutes };
}

async function request(
    token: string,
    patch: Partial<TrackReminderSettings> | null
): Promise<RemoteResult> {
    const result =
        patch === null
            ? await api.get<unknown>(PATH, { token })
            : await api.patch<unknown>(PATH, { token, body: toBody(patch) });

    if (result.kind === 'http-error' && result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY) {
        return { kind: 'rejected' };
    }

    if (result.kind !== 'success') {
        return { kind: 'unavailable' };
    }

    const settings = toSettings(result.data);

    return settings ? { kind: 'settings', settings } : { kind: 'unavailable' };
}

function stillSignedIn(userId: string): boolean {
    return readSession()?.userId === userId;
}

function applyLocal(patch: Partial<TrackReminderSettings>): void {
    replaceTrackReminderSettings({ ...getTrackReminderSettings(), ...patch });
}

export function saveTrackReminderPreference(
    patch: Partial<TrackReminderSettings>
): Promise<SavePreferenceOutcome> {
    return enqueue(async () => {
        const session = readSession();

        if (!session) {
            applyLocal(patch);

            return 'saved';
        }

        const merged = { ...readPendingPreferences(), ...patch };
        const result = await request(session.token, merged);

        if (!stillSignedIn(session.userId)) {
            return 'queued';
        }

        if (result.kind === 'rejected') {
            return 'rejected';
        }

        if (result.kind === 'settings') {
            writePendingPreferences({});
            replaceTrackReminderSettings(result.settings);

            return 'saved';
        }

        writePendingPreferences(merged);
        applyLocal(patch);

        return 'queued';
    });
}

export function syncTrackReminderPreferences(): Promise<void> {
    return enqueue(async () => {
        const session = readSession();

        if (!session) {
            return;
        }

        const pending = readPendingPreferences();
        const hasPending = Object.keys(pending).length > 0;
        const result = await request(session.token, hasPending ? pending : null);

        if (!stillSignedIn(session.userId)) {
            return;
        }

        if (result.kind === 'settings') {
            writePendingPreferences({});
            replaceTrackReminderSettings(result.settings);

            return;
        }

        if (result.kind === 'rejected') {
            writePendingPreferences({});

            const fresh = await request(session.token, null);

            if (fresh.kind === 'settings' && stillSignedIn(session.userId)) {
                replaceTrackReminderSettings(fresh.settings);
            }
        }
    });
}
