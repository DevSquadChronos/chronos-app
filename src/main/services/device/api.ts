import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { api, organizationPath } from '@/main/services/api';
import type { DeviceInfo } from './identity';

export const DEVICE_REPORT_OUTCOME = {
    ACCEPTED: 'accepted',
    THROTTLED: 'throttled',
    REJECTED: 'rejected',
    FAILED: 'failed'
} as const;

export type DeviceReportOutcome =
    (typeof DEVICE_REPORT_OUTCOME)[keyof typeof DEVICE_REPORT_OUTCOME];

/** `status` is the HTTP status, or null when the request never got a response. */
export type DeviceReportResult = { outcome: DeviceReportOutcome; status: number | null };

export async function reportDevice(
    token: string,
    organizationSlug: string,
    info: DeviceInfo
): Promise<DeviceReportResult> {
    const result = await api.put(organizationPath(organizationSlug, '/device'), {
        token,
        body: info
    });

    if (result.kind === 'success') {
        return { outcome: DEVICE_REPORT_OUTCOME.ACCEPTED, status: null };
    }

    if (result.kind !== 'http-error') {
        return { outcome: DEVICE_REPORT_OUTCOME.FAILED, status: null };
    }

    return { outcome: outcomeForStatus(result.status), status: result.status };
}

function outcomeForStatus(status: number): DeviceReportOutcome {
    switch (classifyHttpFailure(status)) {
        case SYNC_FAILURE_KIND.THROTTLED:
            return DEVICE_REPORT_OUTCOME.THROTTLED;
        case SYNC_FAILURE_KIND.ACCOUNT:
        case SYNC_FAILURE_KIND.REJECTED:
            return DEVICE_REPORT_OUTCOME.REJECTED;
        default:
            return DEVICE_REPORT_OUTCOME.FAILED;
    }
}
