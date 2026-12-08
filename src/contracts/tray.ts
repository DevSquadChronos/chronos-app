export const TRAY_STATUS = {
    IDLE: 'idle',
    RUNNING: 'running',
    PAUSED: 'paused'
} as const;

export type TrayStatus = (typeof TRAY_STATUS)[keyof typeof TRAY_STATUS];

export interface TraySession {
    taskId: number;
    taskTitle: string;
    projectName: string;
    durationMs: number;
    runningSince: number | null;
    dailyBaselineMs: number;
}

export interface TrayTask {
    id: number;
    title: string;
    projectName: string;
}

export interface TrayTaskRow extends TrayTask {
    todayMs: number;
    lastTrackedAt: string | null;
    active: boolean;
}

export interface TrayMenuState {
    signedIn: boolean;
    status: TrayStatus;
    organizationSlug: string | null;
    session: TraySession | null;
    lastTask: TrayTask | null;
    workedTodayMs: number;
    tasksUnavailable: boolean;
    today: TrayTaskRow[];
    recent: TrayTaskRow[];
    tasks: TrayTask[];
}
