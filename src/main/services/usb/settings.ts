import { fetchMonitoringSettings } from '@/main/services/screenshot/api';

const DEFAULT_USB_MONITORING = true;

const usbMonitoringBySessionOrganization = new Map<string, boolean>();

function key(userId: string, organizationSlug: string): string {
    return `${userId}:${organizationSlug}`;
}

export async function refreshUsbSetting(
    token: string,
    userId: string,
    organizationSlug: string
): Promise<void> {
    const settings = await fetchMonitoringSettings(token, organizationSlug);

    if (settings) {
        usbMonitoringBySessionOrganization.set(
            key(userId, organizationSlug),
            settings.usbMonitoring
        );
    }
}

export function isUsbMonitoringEnabled(userId: string, organizationSlug: string): boolean {
    return (
        usbMonitoringBySessionOrganization.get(key(userId, organizationSlug)) ??
        DEFAULT_USB_MONITORING
    );
}

export function clearUsbSettings(): void {
    usbMonitoringBySessionOrganization.clear();
}
