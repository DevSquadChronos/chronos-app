import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-track-reminder-preferences';

const get = vi.fn();
const patch = vi.fn();
const readSession = vi.fn();

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));
vi.mock('@/main/services/api', () => ({
    api: {
        get: (...args: unknown[]) => get(...args),
        patch: (...args: unknown[]) => patch(...args)
    }
}));
vi.mock('@/main/services/storage', () => ({ readSession: () => readSession() }));

const SESSION = { token: 'tok', userId: 'u1' };

function body(enabled: boolean, minutes: number) {
    return {
        kind: 'success',
        data: {
            track_reminder: { enabled, first_reminder_minutes: minutes },
            updated_at: '2026-11-17T12:00:00+00:00'
        }
    };
}

async function load() {
    const preferences = await import('@/main/services/track-reminder/preferences');
    const settings = await import('@/main/services/track-reminder/settings');
    const pending = await import('@/main/services/track-reminder/pending');

    return { ...preferences, ...settings, ...pending };
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();

    for (const mock of [get, patch, readSession]) {
        mock.mockReset();
    }

    readSession.mockReturnValue(SESSION);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    rmSync(DIR, { recursive: true, force: true });
});

describe('saveTrackReminderPreference', () => {
    it('patches only the changed key in snake_case and stores the backend answer', async () => {
        patch.mockResolvedValue(body(false, 2));
        const m = await load();

        await expect(m.saveTrackReminderPreference({ enabled: false })).resolves.toBe('saved');

        expect(patch).toHaveBeenCalledWith('/api/auth/preferences', {
            token: 'tok',
            body: { track_reminder: { enabled: false } }
        });
        expect(m.getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 2 });
        expect(m.readPendingPreferences()).toEqual({});
    });

    it('sends first_reminder_minutes for the minutes change', async () => {
        patch.mockResolvedValue(body(true, 7));
        const m = await load();

        await m.saveTrackReminderPreference({ firstReminderMinutes: 7 });

        expect(patch.mock.calls[0][1].body).toEqual({
            track_reminder: { first_reminder_minutes: 7 }
        });
        expect(m.getTrackReminderSettings().firstReminderMinutes).toBe(7);
    });

    it('rejects on 422 and leaves local settings and the queue untouched', async () => {
        patch.mockResolvedValue({ kind: 'http-error', status: 422, data: {} });
        const m = await load();

        await expect(m.saveTrackReminderPreference({ firstReminderMinutes: 5 })).resolves.toBe(
            'rejected'
        );

        expect(m.getTrackReminderSettings().firstReminderMinutes).toBe(2);
        expect(m.readPendingPreferences()).toEqual({});
    });

    it.each([
        ['a network error', { kind: 'network-error' }],
        ['a 500', { kind: 'http-error', status: 500 }],
        ['a 429', { kind: 'http-error', status: 429 }],
        ['a 401', { kind: 'http-error', status: 401 }],
        ['a malformed body', { kind: 'success', data: { preferences: {} } }]
    ])('applies locally and queues the change after %s', async (_n, result) => {
        patch.mockResolvedValue(result);
        const m = await load();

        await expect(m.saveTrackReminderPreference({ enabled: false })).resolves.toBe('queued');

        expect(m.getTrackReminderSettings().enabled).toBe(false);
        expect(m.readPendingPreferences()).toEqual({ enabled: false });
    });

    it('resends earlier queued changes together with the new one', async () => {
        patch.mockResolvedValueOnce({ kind: 'network-error' });
        patch.mockResolvedValueOnce(body(false, 9));
        const m = await load();

        await m.saveTrackReminderPreference({ enabled: false });
        await m.saveTrackReminderPreference({ firstReminderMinutes: 9 });

        expect(patch.mock.calls[1][1].body).toEqual({
            track_reminder: { enabled: false, first_reminder_minutes: 9 }
        });
        expect(m.readPendingPreferences()).toEqual({});
    });

    it('only writes locally when nobody is signed in', async () => {
        readSession.mockReturnValue(null);
        const m = await load();

        await expect(m.saveTrackReminderPreference({ enabled: false })).resolves.toBe('saved');

        expect(patch).not.toHaveBeenCalled();
        expect(m.getTrackReminderSettings().enabled).toBe(false);
    });

    it('drops the answer when the member signed out meanwhile', async () => {
        patch.mockImplementation(async () => {
            readSession.mockReturnValue(null);

            return body(true, 2);
        });
        const m = await load();

        await m.saveTrackReminderPreference({ enabled: true });

        expect(m.getTrackReminderSettings().enabled).toBe(false);
    });

    it('runs concurrent saves one after another', async () => {
        const order: string[] = [];

        patch.mockImplementation(async (_p: string, options: { body: unknown }) => {
            order.push(JSON.stringify(options.body));
            await new Promise((resolve) => setTimeout(resolve, 5));

            return body(false, 5);
        });
        const m = await load();

        await Promise.all([
            m.saveTrackReminderPreference({ enabled: false }),
            m.saveTrackReminderPreference({ firstReminderMinutes: 5 })
        ]);

        expect(order).toEqual([
            JSON.stringify({ track_reminder: { enabled: false } }),
            JSON.stringify({ track_reminder: { first_reminder_minutes: 5 } })
        ]);
    });
});

describe('syncTrackReminderPreferences', () => {
    it('pulls the backend values into the local cache and notifies listeners', async () => {
        get.mockResolvedValue(body(false, 15));
        const m = await load();
        const listener = vi.fn();

        m.onTrackReminderSettingsChange(listener);
        await m.syncTrackReminderPreferences();

        expect(get).toHaveBeenCalledWith('/api/auth/preferences', { token: 'tok' });
        expect(m.getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 15 });
        expect(listener).toHaveBeenCalledWith({ enabled: false, firstReminderMinutes: 15 });
    });

    it('does nothing without a session', async () => {
        readSession.mockReturnValue(null);
        const m = await load();

        await m.syncTrackReminderPreferences();

        expect(get).not.toHaveBeenCalled();
    });

    it('keeps local values when the pull fails', async () => {
        get.mockResolvedValue({ kind: 'network-error' });
        const m = await load();

        await m.syncTrackReminderPreferences();

        expect(m.getTrackReminderSettings()).toEqual({ enabled: false, firstReminderMinutes: 2 });
    });

    it('pushes queued changes instead of pulling, then clears the queue', async () => {
        patch.mockResolvedValueOnce({ kind: 'network-error' });
        const m = await load();

        await m.saveTrackReminderPreference({ firstReminderMinutes: 11 });
        patch.mockResolvedValueOnce(body(true, 11));
        await m.syncTrackReminderPreferences();

        expect(get).not.toHaveBeenCalled();
        expect(patch.mock.calls[1][1].body).toEqual({
            track_reminder: { first_reminder_minutes: 11 }
        });
        expect(m.readPendingPreferences()).toEqual({});
    });

    it('keeps queued changes while the backend stays unreachable', async () => {
        patch.mockResolvedValue({ kind: 'network-error' });
        const m = await load();

        await m.saveTrackReminderPreference({ enabled: false });
        await m.syncTrackReminderPreferences();

        expect(m.readPendingPreferences()).toEqual({ enabled: false });
    });

    it('drops a queue the backend rejects and falls back to the backend values', async () => {
        patch.mockResolvedValueOnce({ kind: 'network-error' });
        const m = await load();

        await m.saveTrackReminderPreference({ enabled: false });
        patch.mockResolvedValueOnce({ kind: 'http-error', status: 422 });
        get.mockResolvedValue(body(true, 3));
        await m.syncTrackReminderPreferences();

        expect(m.readPendingPreferences()).toEqual({});
        expect(m.getTrackReminderSettings()).toEqual({ enabled: true, firstReminderMinutes: 3 });
    });
});
