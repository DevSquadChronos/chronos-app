import type { BaseError } from '@/contracts/errors';
import type { TasksErrorCode } from '@/contracts/organizations';

export interface TimeEntryWrite {
    date: string;
    startedAt: string;
    endedAt: string;
    projectId: number;
    taskId: number;
    reason: string;
    overwrite: boolean;
    version?: string;
}

export type TimeEntryWriteErrorCode =
    | TasksErrorCode
    | 'validation_failed'
    | 'not_found'
    | 'timed_out'
    | 'unsupported'
    | 'organization_missing';

export interface TimeEntryWriteError extends BaseError<TimeEntryWriteErrorCode> {
    fields?: Record<string, string>;
}
