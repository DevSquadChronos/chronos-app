import type {
    MonitoringSettings,
    QueuedScreenshot,
    UploadScreenshotResult
} from '../../../contracts/screenshots';
import { api, apiBaseUrl } from '../api';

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

    if (entry.activityPercent !== null) {
        form.append('activity_percent', String(entry.activityPercent));
    }

    let response: Response;

    try {
        response = await fetch(`${apiBaseUrl()}${path}`, {
            method: 'POST',
            headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
            body: form
        });
    } catch (error) {
        console.error('[screenshot] upload network error', entry.id, error);
        return { ok: false };
    }

    if (!response.ok) {
        let responseBody: unknown;

        try {
            responseBody = await response.json();
        } catch {
            responseBody = await response.text().catch(() => '<unreadable body>');
        }

        console.error(
            '[screenshot] upload rejected',
            entry.id,
            response.status,
            JSON.stringify(responseBody)
        );

        return { ok: false };
    }

    try {
        const body = (await response.json()) as { monitoringSettings: MonitoringSettingsResponse };
        return { ok: true, settings: toMonitoringSettings(body.monitoringSettings) };
    } catch {
        return { ok: true };
    }
}
