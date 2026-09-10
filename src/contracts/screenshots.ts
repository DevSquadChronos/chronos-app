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
}

export type ScreenshotQueueIndex = QueuedScreenshot[];

export interface MonitoringSettings {
    screenshotCapture: boolean;
    screenshotIntervalMinutes: number;
    blurScreenshots: boolean;
}

export interface UploadScreenshotResult {
    ok: boolean;
    settings?: MonitoringSettings;
}

export const SCREENSHOT_WARNING_REASON = {
    PERMISSION_DENIED: 'permission_denied',
    UNKNOWN: 'unknown'
} as const;

export type ScreenshotWarningReason =
    (typeof SCREENSHOT_WARNING_REASON)[keyof typeof SCREENSHOT_WARNING_REASON];

export interface ScreenshotWarning {
    reason: ScreenshotWarningReason;
}
