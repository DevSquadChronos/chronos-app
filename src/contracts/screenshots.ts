import type { SyncFailureKind } from './sync';

export interface QueuedScreenshot {
    id: string;
    clientSessionId: string;
    organizationSlug: string;
    taskId: number;
    memberId: string;
    capturedAt: string;
    displayIndex: number;
    filePath: string;
    uploadAttempts: number;
    activityPercent: number | null;
}

export type ScreenshotQueueIndex = QueuedScreenshot[];

export interface MonitoringSettings {
    screenshotCapture: boolean;
    screenshotIntervalMinutes: number;
    blurScreenshots: boolean;
    idleReminderMinutes: number;
}

export interface UploadScreenshotResult {
    ok: boolean;
    settings?: MonitoringSettings;
    errorKind?: SyncFailureKind;
}

export type ScreenshotWarning = Record<string, never>;
