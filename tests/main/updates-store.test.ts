import { beforeEach, describe, expect, it, vi } from 'vitest';

async function loadStore() {
    return import('@/main/services/updates/store');
}

beforeEach(() => {
    vi.resetModules();
});

describe('updates/store', () => {
    it('notifies listeners on status change', async () => {
        const store = await loadStore();
        const listener = vi.fn();

        store.onUpdateStateChanged(listener);
        store.setUpdateStatus({ state: 'checking', version: null, percent: null, message: null });

        expect(listener).toHaveBeenCalledTimes(1);
        expect(store.getUpdateStatus().state).toBe('checking');
    });

    it('stops notifying after unsubscribe', async () => {
        const store = await loadStore();
        const listener = vi.fn();

        const unsubscribe = store.onUpdateStateChanged(listener);
        unsubscribe();
        store.setUpdateStatus({ state: 'up-to-date', version: null, percent: null, message: null });

        expect(listener).not.toHaveBeenCalled();
    });

    it('allows a downloaded notification once per version', async () => {
        const store = await loadStore();

        expect(store.takeDownloadedNotification('1.2.3')).toBe(true);
        expect(store.takeDownloadedNotification('1.2.3')).toBe(false);
        expect(store.takeDownloadedNotification('1.2.4')).toBe(true);
    });

    it('calls the moment to notify when an update is downloaded and ready', async () => {
        const store = await loadStore();
        const ready = { state: 'downloaded', version: '1.2.3', percent: 100, message: null };

        expect(store.isUpdateReadyMoment('downloading', ready)).toBe(true);
        expect(store.isUpdateReadyMoment('checking', ready)).toBe(true);
    });

    it('also notifies when the background download fails, since Settings can still install', async () => {
        const store = await loadStore();
        const available = { state: 'available', version: '1.2.3', percent: null, message: null };

        expect(store.isUpdateReadyMoment('downloading', available)).toBe(true);
    });

    it('stays quiet while a found release is still downloading, or without a version', async () => {
        const store = await loadStore();

        expect(
            store.isUpdateReadyMoment('checking', {
                state: 'available',
                version: '1.2.3',
                percent: null,
                message: null
            })
        ).toBe(false);
        expect(
            store.isUpdateReadyMoment('available', {
                state: 'downloading',
                version: '1.2.3',
                percent: 10,
                message: null
            })
        ).toBe(false);
        expect(
            store.isUpdateReadyMoment('downloading', {
                state: 'downloaded',
                version: null,
                percent: 100,
                message: null
            })
        ).toBe(false);
    });
});

describe('constants/app', () => {
    it('exposes a non-empty copyright with the current year', async () => {
        const { APP_COPYRIGHT } = await import('@/main/constants/app');

        expect(APP_COPYRIGHT).toContain(String(new Date().getFullYear()));
        expect(APP_COPYRIGHT).toContain('DevSquad');
    });
});
