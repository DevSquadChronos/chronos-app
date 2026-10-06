import type {
    MonitoringSettings,
    QueuedScreenshot,
    UploadScreenshotResult
} from '@/contracts/screenshots';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { DEFAULT_IDLE_REMINDER_MINUTES } from '@/main/constants/idle';
import { api } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

interface MonitoringSettingsResponse {
    screenshotCapture: boolean;
    screenshotInterval: number;
    blurScreenshots: boolean;
    idleReminder?: unknown;
}

function toIdleReminderMinutes(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
        return DEFAULT_IDLE_REMINDER_MINUTES;
    }

    return raw;
}

function toMonitoringSettings(raw: MonitoringSettingsResponse): MonitoringSettings {
    return {
        screenshotCapture: raw.screenshotCapture,
        screenshotIntervalMinutes: raw.screenshotInterval,
        blurScreenshots: raw.blurScreenshots,
        idleReminderMinutes: toIdleReminderMinutes(raw.idleReminder)
    };
}

function toBackendTimestamp(capturedAtIso: string): string {
    return capturedAtIso.replace(/\.\d{3}Z$/, '+00:00').replace(/Z$/, '+00:00');
}

export async function fetchMonitoringSettings(
    token: string,
    organizationSlug: string
): Promise<MonitoringSettings | null> {
    const path = `/api/organizations/${encodeURIComponent(organizationSlug)}/monitoring-settings`;

    const result = await api.get<{ monitoringSettings: MonitoringSettingsResponse }>(path, {
        token
    });

    if (result.kind !== 'success') {
        console.error('[screenshot] monitoring-settings fetch failed', organizationSlug, result);
        return null;
    }

    return toMonitoringSettings(result.data.monitoringSettings);
}

export async function uploadQueuedScreenshot(
    token: string,
    entry: QueuedScreenshot,
    imageBytes: Buffer
): Promise<UploadScreenshotResult> {
    const path = `/api/organizations/${encodeURIComponent(entry.organizationSlug)}/tracking/sessions/${encodeURIComponent(entry.clientSessionId)}/screenshots`;

    const fields = {
        captured_at: toBackendTimestamp(entry.capturedAt),
        display_index: String(entry.displayIndex),
        client_id: entry.id
    };
    const form = new FormData();
    form.append(
        'image',
        new Blob([new Uint8Array(imageBytes)], { type: 'image/png' }),
        `${entry.id}.png`
    );

    for (const [name, value] of Object.entries(fields)) form.append(name, value);

    const result = await signedApi.post<
        { monitoringSettings: MonitoringSettingsResponse } | undefined
    >(path, { token, body: form, multipart: { fields, imageBytes } });

    if (result.kind === 'network-error') {
        return { ok: false, errorKind: SYNC_FAILURE_KIND.RETRYABLE };
    }

    if (result.kind === 'http-error') {
        return { ok: false, errorKind: classifyHttpFailure(result.status) };
    }

    if (result.data === undefined) {
        return { ok: true };
    }

    return { ok: true, settings: toMonitoringSettings(result.data.monitoringSettings) };
}
