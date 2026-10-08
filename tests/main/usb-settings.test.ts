import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMonitoringSettings = vi.fn();

vi.mock('@/main/services/screenshot/api', () => ({
    fetchMonitoringSettings: (...args: unknown[]) => fetchMonitoringSettings(...args)
}));

function settings(usbMonitoring: boolean) {
    return {
        screenshotCapture: true,
        screenshotIntervalMinutes: 10,
        blurScreenshots: false,
        idleReminderMinutes: 5,
        usbMonitoring
    };
}

async function loadSettings() {
    vi.resetModules();

    return import('@/main/services/usb/settings');
}

describe('usb settings', () => {
    beforeEach(() => {
        fetchMonitoringSettings.mockReset();
    });

    it('assumes on when nothing was ever received', async () => {
        const usbSettings = await loadSettings();

        expect(usbSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(true);
    });

    it.each([true, false])('stores a fetched value of %s', async (value) => {
        fetchMonitoringSettings.mockResolvedValue(settings(value));
        const usbSettings = await loadSettings();

        await usbSettings.refreshUsbSetting('token-123', 'member-1', 'atlas-labs');

        expect(fetchMonitoringSettings).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(usbSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(value);
    });

    it('keeps the cached value when a refresh fails', async () => {
        fetchMonitoringSettings.mockResolvedValueOnce(settings(false)).mockResolvedValueOnce(null);
        const usbSettings = await loadSettings();

        await usbSettings.refreshUsbSetting('token-123', 'member-1', 'atlas-labs');
        await usbSettings.refreshUsbSetting('token-123', 'member-1', 'atlas-labs');

        expect(usbSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(false);
    });

    it('keys the value by member and organization', async () => {
        fetchMonitoringSettings.mockResolvedValue(settings(false));
        const usbSettings = await loadSettings();

        await usbSettings.refreshUsbSetting('token-123', 'member-1', 'atlas-labs');

        expect(usbSettings.isUsbMonitoringEnabled('member-1', 'orbit-works')).toBe(true);
        expect(usbSettings.isUsbMonitoringEnabled('member-2', 'atlas-labs')).toBe(true);
    });

    it('forgets everything on clear', async () => {
        fetchMonitoringSettings.mockResolvedValue(settings(false));
        const usbSettings = await loadSettings();

        await usbSettings.refreshUsbSetting('token-123', 'member-1', 'atlas-labs');
        usbSettings.clearUsbSettings();

        expect(usbSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(true);
    });
});
