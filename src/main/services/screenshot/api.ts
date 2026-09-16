import type {
    MonitoringSettings,
    QueuedScreenshot,
    UploadScreenshotErrorKind,
    UploadScreenshotResult
} from '../../../contracts/screenshots';
import { HTTP_STATUS } from '../../constants/http-status';
import { api } from '../api';

const DEFAULT_IDLE_REMINDER_MINUTES = 5;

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

function classifyUploadError(status: number): UploadScreenshotErrorKind {
    if (status === HTTP_STATUS.UNAUTHORIZED || status === HTTP_STATUS.FORBIDDEN) return 'account';
    if (status === HTTP_STATUS.NOT_FOUND || status === HTTP_STATUS.UNPROCESSABLE_ENTITY)
        return 'rejected';

    return 'retryable';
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

    const form = new FormData();
    form.append(
        'image',
        new Blob([new Uint8Array(imageBytes)], { type: 'image/png' }),
        `${entry.id}.png`
    );
    form.append('captured_at', toBackendTimestamp(entry.capturedAt));
    form.append('display_index', String(entry.displayIndex));
    form.append('client_id', entry.id);

    if (entry.activityPercent !== null) {
        form.append('activity_percent', String(entry.activityPercent));
    }

    const result = await api.post<{ monitoringSettings: MonitoringSettingsResponse } | undefined>(
        path,
        { token, body: form }
    );

    if (result.kind === 'network-error') {
        return { ok: false, errorKind: 'retryable' };
    }

    if (result.kind === 'http-error') {
        return { ok: false, errorKind: classifyUploadError(result.status) };
    }

    if (result.data === undefined) {
        return { ok: true };
    }

    return { ok: true, settings: toMonitoringSettings(result.data.monitoringSettings) };
}
