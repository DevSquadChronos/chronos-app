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
