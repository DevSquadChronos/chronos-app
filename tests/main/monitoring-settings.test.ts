import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMonitoringSettings = vi.fn();

vi.mock('@/main/services/screenshot/api', () => ({
    fetchMonitoringSettings: (...args: unknown[]) => fetchMonitoringSettings(...args)
}));

function settings(usbMonitoring: boolean, gitRemoteMonitoring = usbMonitoring) {
    return {
        screenshotCapture: true,
        screenshotIntervalMinutes: 10,
        blurScreenshots: false,
        idleReminderMinutes: 5,
        usbMonitoring,
        gitRemoteMonitoring
    };
}

async function loadSettings() {
    vi.resetModules();

    return import('@/main/services/monitoring-settings');
}

describe('monitoring settings', () => {
    beforeEach(() => {
        fetchMonitoringSettings.mockReset();
    });

    it('assumes both monitors on when nothing was ever received', async () => {
        const monitoringSettings = await loadSettings();

        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(true);
        expect(monitoringSettings.isGitRemoteMonitoringEnabled('member-1', 'atlas-labs')).toBe(
            true
        );
    });

    it.each([true, false])('stores a fetched usb value of %s', async (value) => {
        fetchMonitoringSettings.mockResolvedValue(settings(value));
        const monitoringSettings = await loadSettings();

        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');

        expect(fetchMonitoringSettings).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(value);
    });

    it('stores the git remote value independently of usb', async () => {
        fetchMonitoringSettings.mockResolvedValue(settings(true, false));
        const monitoringSettings = await loadSettings();

        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');

        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(true);
        expect(monitoringSettings.isGitRemoteMonitoringEnabled('member-1', 'atlas-labs')).toBe(
            false
        );
    });

    it('keeps the cached values when a refresh fails', async () => {
        fetchMonitoringSettings.mockResolvedValueOnce(settings(false)).mockResolvedValueOnce(null);
        const monitoringSettings = await loadSettings();

        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');
        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');

        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(false);
        expect(monitoringSettings.isGitRemoteMonitoringEnabled('member-1', 'atlas-labs')).toBe(
            false
        );
    });

    it('keys the values by member and organization', async () => {
        fetchMonitoringSettings.mockResolvedValue(settings(false));
        const monitoringSettings = await loadSettings();

        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');

        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'orbit-works')).toBe(true);
        expect(monitoringSettings.isGitRemoteMonitoringEnabled('member-2', 'atlas-labs')).toBe(
            true
        );
    });

    it('forgets everything on clear', async () => {
        fetchMonitoringSettings.mockResolvedValue(settings(false));
        const monitoringSettings = await loadSettings();

        await monitoringSettings.refreshMonitoringSettings('token-123', 'member-1', 'atlas-labs');
        monitoringSettings.clearMonitoringSettings();

        expect(monitoringSettings.isUsbMonitoringEnabled('member-1', 'atlas-labs')).toBe(true);
        expect(monitoringSettings.isGitRemoteMonitoringEnabled('member-1', 'atlas-labs')).toBe(
            true
        );
    });
});
