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

    it('sends the screenshot capture warning to the window, and clears it with null', async () => {
        const events = await import('@/main/ipc/tracking-events');
        const win = createWindow();

        events.emitScreenshotCaptureWarning(win as never, {});
        events.emitScreenshotCaptureWarning(win as never, null);

        expect(win.webContents.send.mock.calls).toEqual([
            ['screenshot:on-capture-warning', {}],
            ['screenshot:on-capture-warning', null]
        ]);
    });

    it('skips the screenshot capture warning without a live window', async () => {
        const events = await import('@/main/ipc/tracking-events');
        const destroyed = createWindow();
        destroyed.isDestroyed = () => true;

        expect(() => events.emitScreenshotCaptureWarning(null, {})).not.toThrow();
        events.emitScreenshotCaptureWarning(destroyed as never, {});

        expect(destroyed.webContents.send).not.toHaveBeenCalled();
    });
});
