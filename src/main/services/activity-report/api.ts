import type { QueuedActivityReport, UploadActivityReportResult } from '@/contracts/activity';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { organizationPath, toBackendTimestamp } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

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
            keyboard_activity_percent: entry.keyboardActivityPercent,
            keystrokes: entry.keystrokes,
            mouse_movements: entry.mouseMovements,
            meeting_app: entry.meetingApp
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
