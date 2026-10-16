import { readSession } from '@/main/services/storage';
import { refreshMonitoringSettings } from './monitoring-settings';
import * as gitRemotes from './git-remotes';
import * as usb from './usb';

let activeOrganizationSlug: string | null = null;

export function setActiveOrganization(slug: string | null): void {
    activeOrganizationSlug = slug;
    usb.setActiveOrganization(slug);
    gitRemotes.setActiveOrganization(slug);
}

export async function refreshAndReconcileMonitoring(): Promise<void> {
    const session = readSession();
    const slug = activeOrganizationSlug;

    if (session && slug) await refreshMonitoringSettings(session.token, session.userId, slug);

    await Promise.all([
        usb.applyUsbMonitoringSetting().catch((error: unknown) => {
            console.error('[usb] setting refresh failed', error);
        }),
        gitRemotes.applyGitRemoteMonitoringSetting().catch((error: unknown) => {
            console.error('[git-remotes] setting refresh failed', error);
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
