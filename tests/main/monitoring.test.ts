import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const refreshMonitoringSettings = vi.fn();
const usb = {
    setActiveOrganization: vi.fn(),
    applyUsbMonitoringSetting: vi.fn(),
    reconcileUsbMonitoring: vi.fn(),
    stopUsbMonitoring: vi.fn()
};
const gitRemotes = {
    setActiveOrganization: vi.fn(),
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

vi.mock('@/main/services/usb', () => usb);
vi.mock('@/main/services/git-remotes', () => gitRemotes);

async function load() {
    vi.resetModules();

    return import('@/main/services/monitoring');
}

describe('monitoring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        refreshMonitoringSettings.mockResolvedValue(undefined);
        usb.applyUsbMonitoringSetting.mockResolvedValue(undefined);
        gitRemotes.applyGitRemoteMonitoringSetting.mockResolvedValue(undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('forwards the active organization to both monitors', async () => {
        const monitoring = await load();

        monitoring.setActiveOrganization('atlas-labs');

        expect(usb.setActiveOrganization).toHaveBeenCalledWith('atlas-labs');
        expect(gitRemotes.setActiveOrganization).toHaveBeenCalledWith('atlas-labs');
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

    it('only reconciles without a session or organization', async () => {
        const monitoring = await load();

        await monitoring.refreshAndReconcileMonitoring();

        expect(refreshMonitoringSettings).not.toHaveBeenCalled();
        expect(gitRemotes.applyGitRemoteMonitoringSetting).toHaveBeenCalled();
    });

    it('stops both monitors', async () => {
        const monitoring = await load();

        monitoring.stopMonitoring();

        expect(usb.stopUsbMonitoring).toHaveBeenCalled();
        expect(gitRemotes.stopGitRemoteMonitoring).toHaveBeenCalled();
    });
});
