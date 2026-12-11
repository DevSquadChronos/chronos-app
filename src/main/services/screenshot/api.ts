import type {
    MonitoringSettings,
    QueuedScreenshot,
    UploadScreenshotResult
} from '@/contracts/screenshots';
import { SYNC_FAILURE_KIND } from '@/contracts/sync';
import { classifyHttpFailure } from '@/main/constants/http-status';
import { DEFAULT_IDLE_REMINDER_MINUTES } from '@/main/constants/idle';
import { api, toBackendTimestamp } from '@/main/services/api';
import { signedApi } from '@/main/services/signing/signed-api';

interface MonitoringSettingsResponse {
    screenshotCapture: boolean;
    screenshotInterval: number;
    blurScreenshots: boolean;
    idleReminder?: unknown;
    usbMonitoring?: unknown;
    gitRemoteMonitoring?: unknown;
}

function toIdleReminderMinutes(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
        return DEFAULT_IDLE_REMINDER_MINUTES;
    }

    return raw;
}

function isMonitoringSettingsResponse(raw: unknown): raw is MonitoringSettingsResponse {
    if (typeof raw !== 'object' || raw === null) {
        return false;
    }

    const settings = raw as Record<string, unknown>;

    return (
        typeof settings.screenshotCapture === 'boolean' &&
        typeof settings.screenshotInterval === 'number' &&
        typeof settings.blurScreenshots === 'boolean'
    );
}

function toMonitoringSettings(raw: MonitoringSettingsResponse): MonitoringSettings {
    return {
        screenshotCapture: raw.screenshotCapture,
        screenshotIntervalMinutes: raw.screenshotInterval,
        blurScreenshots: raw.blurScreenshots,
        idleReminderMinutes: toIdleReminderMinutes(raw.idleReminder),
        usbMonitoring: raw.usbMonitoring === true,
        gitRemoteMonitoring: raw.gitRemoteMonitoring === true
    };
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

    const result = await signedApi.post<{ monitoringSettings?: unknown } | undefined>(path, {
        token,
        body: form
    });

    if (result.kind === 'network-error') {
        return { ok: false, errorKind: SYNC_FAILURE_KIND.RETRYABLE };
    }

    if (result.kind === 'http-error') {
        return { ok: false, errorKind: classifyHttpFailure(result.status) };
    }

    const raw = result.data?.monitoringSettings;

    if (!isMonitoringSettingsResponse(raw)) {
        return { ok: true };
    }

    return { ok: true, settings: toMonitoringSettings(raw) };
}
