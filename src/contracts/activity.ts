import type { SyncFailureKind } from './sync';

export interface QueuedActivityReport {
    id: string;
    clientSessionId: string;
    organizationSlug: string;
    taskId: number;
    userId: string;
    capturedAt: string;
    mouseActivityPercent: number;
    keyboardActivityPercent: number;
    keystrokes: number | null;
    mouseMovements: number | null;
    uploadAttempts: number;
}

export interface UploadActivityReportResult {
    ok: boolean;
    errorKind?: SyncFailureKind;
}
