import { beforeEach, describe, expect, it, vi } from 'vitest';

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

describe('tracking state listeners', () => {
    beforeEach(() => vi.resetModules());

    it('notifies the tray and every added listener, until each unsubscribes', async () => {
        const events = await import('@/main/ipc/tracking-events');
        const tray = vi.fn();
        const first = vi.fn();
        const second = vi.fn();

        events.setTrayTrackingStateListener(tray);
        const stopFirst = events.addTrackingStateListener(first);
        events.addTrackingStateListener(second);

        events.emitTrackingStateChanged(createWindow() as never, null);
        stopFirst();
        events.emitTrackingStateChanged(createWindow() as never, null);

        expect(tray).toHaveBeenCalledTimes(2);
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(2);
    });
});
