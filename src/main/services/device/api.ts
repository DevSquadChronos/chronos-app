import { HTTP_STATUS } from '@/main/constants/http-status';
import { api, organizationPath } from '@/main/services/api';
import type { DeviceInfo } from './identity';

export const DEVICE_REPORT_OUTCOME = {
    ACCEPTED: 'accepted',
    THROTTLED: 'throttled',
    FAILED: 'failed'
} as const;

export type DeviceReportOutcome =
    (typeof DEVICE_REPORT_OUTCOME)[keyof typeof DEVICE_REPORT_OUTCOME];

export async function reportDevice(
    token: string,
    organizationSlug: string,
    info: DeviceInfo
): Promise<DeviceReportOutcome> {
    const result = await api.put(organizationPath(organizationSlug, '/device'), {
        token,
        body: info
    });

    if (result.kind === 'success') {
        return DEVICE_REPORT_OUTCOME.ACCEPTED;
    }

    return result.kind === 'http-error' && result.status === HTTP_STATUS.TOO_MANY_REQUESTS
        ? DEVICE_REPORT_OUTCOME.THROTTLED
        : DEVICE_REPORT_OUTCOME.FAILED;
}
