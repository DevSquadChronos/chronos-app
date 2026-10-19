import type { QueuedTimeReport, UploadTimeReportResult } from '@/contracts/time-report';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { organizationPath } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

function toBackendTimestamp(capturedAtIso: string): string {
    return capturedAtIso.replace(/\.\d{3}Z$/, '+00:00').replace(/Z$/, '+00:00');
}

export async function uploadTimeReport(
    token: string,
    entry: QueuedTimeReport
): Promise<UploadTimeReportResult> {
    const path = organizationPath(
        entry.organizationSlug,
        `/tracking/sessions/${encodeURIComponent(entry.clientSessionId)}/time`
    );

    const result = await signedApi.patch(path, {
        token,
        body: {
            captured_at: toBackendTimestamp(entry.capturedAt),
            elapsed_ms: entry.elapsedMs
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
