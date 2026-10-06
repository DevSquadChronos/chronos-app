import type { QueuedActivityReport, UploadActivityReportResult } from '@/contracts/activity';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { organizationPath } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

function toBackendTimestamp(capturedAtIso: string): string {
    return capturedAtIso.replace(/\.\d{3}Z$/, '+00:00').replace(/Z$/, '+00:00');
}

export async function uploadActivityReport(
    token: string,
    entry: QueuedActivityReport
): Promise<UploadActivityReportResult> {
    const path = organizationPath(
        entry.organizationSlug,
        `/tracking/sessions/${encodeURIComponent(entry.clientSessionId)}/activity`
    );

    const result = await signedApi.post(path, {
        token,
        body: {
            captured_at: toBackendTimestamp(entry.capturedAt),
            mouse_activity_percent: entry.mouseActivityPercent,
            keyboard_activity_percent: entry.keyboardActivityPercent
        }
    });

    if (result.kind === 'network-error') {
        return { ok: false, errorKind: SYNC_FAILURE_KIND.RETRYABLE };
    }

    if (result.kind === 'http-error') {
        return { ok: false, errorKind: classifyHttpFailure(result.status) };
    }

    return { ok: true };
}
