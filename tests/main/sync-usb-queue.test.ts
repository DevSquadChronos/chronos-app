import { describe, expect, it, vi } from 'vitest';

async function loadModules() {
    vi.resetModules();

    const usbQueue = await import('@/main/services/sync/usb-queue');
    const account = await import('@/main/services/sync/account');

    return { usbQueue, account };
}

describe('usb queue', () => {
    it('starts unpaused', async () => {
        const { usbQueue } = await loadModules();

        expect(usbQueue.isUsbQueuePaused()).toBe(false);
    });

    it('pauses and resumes', async () => {
        const { usbQueue } = await loadModules();

        usbQueue.pauseAccountSync();
        expect(usbQueue.isUsbQueuePaused()).toBe(true);

        usbQueue.resumeAccountSync();
        expect(usbQueue.isUsbQueuePaused()).toBe(false);
    });

    it('follows pauseAllSync and resumeAllSync', async () => {
        const { usbQueue, account } = await loadModules();

        account.pauseAllSync();
        expect(usbQueue.isUsbQueuePaused()).toBe(true);

        account.resumeAllSync();
        expect(usbQueue.isUsbQueuePaused()).toBe(false);
    });
});
