import type { SyncFailureKind } from './sync';

export interface QueuedTimeReport {
    id: string;
    clientSessionId: string;
    organizationSlug: string;
    taskId: number;
    userId: string;
    capturedAt: string;
    elapsedMs: number;
    uploadAttempts: number;
}

export interface UploadTimeReportResult {
    ok: boolean;
    errorKind?: SyncFailureKind;
}
