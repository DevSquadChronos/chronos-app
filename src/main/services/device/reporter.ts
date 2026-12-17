import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { readSession } from '@/main/services/storage';
import { clearBackoff, isBackedOff, noteThrottled } from '@/main/services/sync/backoff';
import { isOnline } from '@/main/services/sync/heartbeat';
import { DEVICE_REPORT_OUTCOME, reportDevice } from './api';
import { getDeviceInfo } from './identity';

const REPORT_INTERVAL_MS = 55 * 60_000;
const BACKOFF_KEY = 'device-report';

let lastReport: { organizationSlug: string; at: number } | null = null;

function isDue(organizationSlug: string, force: boolean): boolean {
    return (
        force ||
        lastReport === null ||
        lastReport.organizationSlug !== organizationSlug ||
        Date.now() - lastReport.at >= REPORT_INTERVAL_MS
    );
}

/**
 * Tells the server this computer is running the app for the active organization,
 * at most once an hour unless forced or the organization changed. Failures back off,
 * and a refusal (401/403/404/422) waits for the next hourly report.
 */
export async function maybeReportDevice({
    force = false
}: { force?: boolean } = {}): Promise<void> {
    const session = readSession();
    const organizationSlug = getActiveOrganizationSlug();

    if (
        !session ||
        !organizationSlug ||
        !isOnline() ||
        !isDue(organizationSlug, force) ||
        isBackedOff(BACKOFF_KEY)
    ) {
        return;
    }

    const { outcome, status } = await reportDevice(
        session.token,
        organizationSlug,
        getDeviceInfo()
    );

    if (outcome === DEVICE_REPORT_OUTCOME.ACCEPTED) {
        clearBackoff(BACKOFF_KEY);
        lastReport = { organizationSlug, at: Date.now() };

        return;
    }

    if (outcome === DEVICE_REPORT_OUTCOME.REJECTED) {
        lastReport = { organizationSlug, at: Date.now() };
    } else {
        noteThrottled(BACKOFF_KEY);
    }

    console.error('[device] report failed', organizationSlug, status ?? 'network error');
}
