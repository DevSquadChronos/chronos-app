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
});

describe('constants/app', () => {
    it('exposes a non-empty copyright with the current year', async () => {
        const { APP_COPYRIGHT } = await import('@/main/constants/app');

        expect(APP_COPYRIGHT).toContain(String(new Date().getFullYear()));
        expect(APP_COPYRIGHT).toContain('DevSquad');
    });
});
