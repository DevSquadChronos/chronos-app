import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { readSession } from '@/main/services/storage';
import * as gitRemotes from './git-remotes';
import { refreshMonitoringSettings } from './monitoring-settings';
import { refreshScreenshotSettings } from './screenshot';
import * as usb from './usb';

export async function refreshAndReconcileMonitoring(): Promise<void> {
    const session = readSession();
    const slug = getActiveOrganizationSlug();

    if (session && slug) {
        await refreshMonitoringSettings(session.token, session.userId, slug);
    }

    await Promise.all([
        usb.applyUsbMonitoringSetting().catch((error: unknown) => {
            console.error('[usb] setting refresh failed', error);
        }),
        gitRemotes.applyGitRemoteMonitoringSetting().catch((error: unknown) => {
            console.error('[git-remotes] setting refresh failed', error);
        }),
        refreshScreenshotSettings().catch((error: unknown) => {
            console.error('[screenshot] setting refresh failed', error);
        })
    ]);
}

export async function reconcileMonitoring(): Promise<void> {
    await Promise.all([usb.reconcileUsbMonitoring(), gitRemotes.reconcileGitRemoteMonitoring()]);
}

export function stopMonitoring(): void {
    usb.stopUsbMonitoring();
    gitRemotes.stopGitRemoteMonitoring();
}
