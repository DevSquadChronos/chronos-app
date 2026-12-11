import { fetchMonitoringSettings } from '@/main/services/screenshot/api';

interface CachedMonitoringSettings {
    usbMonitoring: boolean;
    gitRemoteMonitoring: boolean;
}

const DEFAULT_SETTINGS: CachedMonitoringSettings = {
    usbMonitoring: true,
    gitRemoteMonitoring: true
};

const settingsBySessionOrganization = new Map<string, CachedMonitoringSettings>();

function key(userId: string, organizationSlug: string): string {
    return `${userId}:${organizationSlug}`;
}

function cached(userId: string, organizationSlug: string): CachedMonitoringSettings {
    return settingsBySessionOrganization.get(key(userId, organizationSlug)) ?? DEFAULT_SETTINGS;
}

export async function refreshMonitoringSettings(
    token: string,
    userId: string,
    organizationSlug: string
): Promise<void> {
    const settings = await fetchMonitoringSettings(token, organizationSlug);

    if (settings) {
        settingsBySessionOrganization.set(key(userId, organizationSlug), {
            usbMonitoring: settings.usbMonitoring,
            gitRemoteMonitoring: settings.gitRemoteMonitoring
        });
    }
}

export function isUsbMonitoringEnabled(userId: string, organizationSlug: string): boolean {
    return cached(userId, organizationSlug).usbMonitoring;
}

export function isGitRemoteMonitoringEnabled(userId: string, organizationSlug: string): boolean {
    return cached(userId, organizationSlug).gitRemoteMonitoring;
}

export function clearMonitoringSettings(): void {
    settingsBySessionOrganization.clear();
}
