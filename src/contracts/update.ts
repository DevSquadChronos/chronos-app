export const UPDATE_STATE = {
    IDLE: 'idle',
    CHECKING: 'checking',
    UP_TO_DATE: 'up-to-date',
    AVAILABLE: 'available',
    DOWNLOADING: 'downloading',
    DOWNLOADED: 'downloaded',
    ERROR: 'error'
} as const;

export type UpdateState = (typeof UPDATE_STATE)[keyof typeof UPDATE_STATE];

export interface UpdateStatus {
    state: UpdateState;
    version: string | null;
    percent: number | null;
    message: string | null;
}

export interface AppInfo {
    name: string;
    version: string;
    platform: string;
    copyright: string;
}
