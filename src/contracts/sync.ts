export const SYNC_QUEUE_STATE = {
    IDLE: 'idle',
    PENDING: 'pending',
    PAUSED: 'paused'
} as const;

export type SyncQueueState = (typeof SYNC_QUEUE_STATE)[keyof typeof SYNC_QUEUE_STATE];

export interface SyncStatus {
    controlQueue: SyncQueueState;
    mediaQueue: SyncQueueState;
    offline: boolean;
}
