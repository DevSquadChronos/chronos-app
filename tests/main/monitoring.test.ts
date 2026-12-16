import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const refreshMonitoringSettings = vi.fn();
const refreshScreenshotSettings = vi.fn();
const usb = {
    applyUsbMonitoringSetting: vi.fn(),
    reconcileUsbMonitoring: vi.fn(),
    stopUsbMonitoring: vi.fn()
};
const gitRemotes = {
    applyGitRemoteMonitoringSetting: vi.fn(),
    reconcileGitRemoteMonitoring: vi.fn(),
    stopGitRemoteMonitoring: vi.fn()
};

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/monitoring-settings', () => ({
    refreshMonitoringSettings: (...args: unknown[]) => refreshMonitoringSettings(...args)
}));

vi.mock('@/main/services/screenshot', () => ({
    refreshScreenshotSettings: (...args: unknown[]) => refreshScreenshotSettings(...args)
}));

vi.mock('@/main/services/usb', () => usb);
vi.mock('@/main/services/git-remotes', () => gitRemotes);

async function load() {
    vi.resetModules();

    const { setActiveOrganizationSlug } = await import('@/main/services/active-organization');

    return {
        ...(await import('@/main/services/monitoring')),
        setActiveOrganization: setActiveOrganizationSlug
    };
}

describe('monitoring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        refreshMonitoringSettings.mockResolvedValue(undefined);
        refreshScreenshotSettings.mockResolvedValue(undefined);
        usb.applyUsbMonitoringSetting.mockResolvedValue(undefined);
        gitRemotes.applyGitRemoteMonitoringSetting.mockResolvedValue(undefined);
        usb.reconcileUsbMonitoring.mockResolvedValue(undefined);
        gitRemotes.reconcileGitRemoteMonitoring.mockResolvedValue(undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('refreshes the settings once, then applies them to both monitors', async () => {
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');
        await monitoring.refreshAndReconcileMonitoring();

        expect(refreshMonitoringSettings).toHaveBeenCalledTimes(1);
        expect(refreshMonitoringSettings).toHaveBeenCalledWith(
            'token-123',
            'member-1',
            'atlas-labs'
        );
        expect(refreshMonitoringSettings.mock.invocationCallOrder[0]).toBeLessThan(
            gitRemotes.applyGitRemoteMonitoringSetting.mock.invocationCallOrder[0]
        );
        expect(usb.applyUsbMonitoringSetting).toHaveBeenCalled();
    });

    it('still applies the git remote setting when usb fails', async () => {
        usb.applyUsbMonitoringSetting.mockRejectedValue(new Error('usb broke'));
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');
        await monitoring.refreshAndReconcileMonitoring();

        expect(gitRemotes.applyGitRemoteMonitoringSetting).toHaveBeenCalled();
    });

    it('still applies the usb setting when the git remote setting fails', async () => {
        gitRemotes.applyGitRemoteMonitoringSetting.mockRejectedValue(new Error('git broke'));
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');
        await expect(monitoring.refreshAndReconcileMonitoring()).resolves.toBeUndefined();

        expect(usb.applyUsbMonitoringSetting).toHaveBeenCalled();
        expect(console.error).toHaveBeenCalledWith(
            '[git-remotes] setting refresh failed',
            expect.any(Error)
        );
    });

    it('refreshes the screenshot settings even when the usb setting fails', async () => {
        usb.applyUsbMonitoringSetting.mockRejectedValue(new Error('usb broke'));
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');
        await monitoring.refreshAndReconcileMonitoring();

        expect(refreshScreenshotSettings).toHaveBeenCalledTimes(1);
    });

    it('still applies the other settings when the screenshot refresh fails', async () => {
        refreshScreenshotSettings.mockRejectedValue(new Error('screenshot broke'));
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');
        await expect(monitoring.refreshAndReconcileMonitoring()).resolves.toBeUndefined();

        expect(usb.applyUsbMonitoringSetting).toHaveBeenCalled();
        expect(console.error).toHaveBeenCalledWith(
            '[screenshot] setting refresh failed',
            expect.any(Error)
        );
    });

    it('only reconciles without a session or organization', async () => {
        const monitoring = await load();

        await monitoring.refreshAndReconcileMonitoring();

        expect(refreshMonitoringSettings).not.toHaveBeenCalled();
        expect(gitRemotes.applyGitRemoteMonitoringSetting).toHaveBeenCalled();
    });

    it('reconciles both monitors from their current settings', async () => {
        const monitoring = await load();

        await monitoring.reconcileMonitoring();

        expect(usb.reconcileUsbMonitoring).toHaveBeenCalledTimes(1);
        expect(gitRemotes.reconcileGitRemoteMonitoring).toHaveBeenCalledTimes(1);
    });

    it('stops both monitors', async () => {
        const monitoring = await load();

        monitoring.stopMonitoring();

        expect(usb.stopUsbMonitoring).toHaveBeenCalled();
        expect(gitRemotes.stopGitRemoteMonitoring).toHaveBeenCalled();
    });
});
