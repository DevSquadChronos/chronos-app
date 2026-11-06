import type { SyncFailureKind } from './sync';

export interface QueuedScreenshot {
    id: string;
    clientSessionId: string;
    organizationSlug: string;
    taskId: number;
    userId: string;
    capturedAt: string;
    displayIndex: number;
    filePath: string;
    uploadAttempts: number;
}

export type ScreenshotQueueIndex = QueuedScreenshot[];

export interface MonitoringSettings {
    screenshotCapture: boolean;
    screenshotIntervalMinutes: number;
    blurScreenshots: boolean;
    idleReminderMinutes: number;
    usbMonitoring: boolean;
    gitRemoteMonitoring: boolean;
}

export interface UploadScreenshotResult {
    ok: boolean;
    settings?: MonitoringSettings;
    errorKind?: SyncFailureKind;
}

export type ScreenshotWarning = Record<string, never>;
