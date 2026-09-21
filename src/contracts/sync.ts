export const SYNC_QUEUE_STATE = {
    IDLE: 'idle',
    PENDING: 'pending',
    PAUSED: 'paused'
} as const;

export type SyncQueueState = (typeof SYNC_QUEUE_STATE)[keyof typeof SYNC_QUEUE_STATE];

export interface SyncStatus {
    controlQueue: SyncQueueState;
    mediaQueue: SyncQueueState;
    online: boolean;
    offline: boolean;
}

export const SYNC_FAILURE_KIND = {
    ACCOUNT: 'account',
    REJECTED: 'rejected',
    RETRYABLE: 'retryable'
} as const;

export type SyncFailureKind = (typeof SYNC_FAILURE_KIND)[keyof typeof SYNC_FAILURE_KIND];
