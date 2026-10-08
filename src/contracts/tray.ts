export const TRAY_STATUS = {
    IDLE: 'idle',
    RUNNING: 'running',
    PAUSED: 'paused'
} as const;

export type TrayStatus = (typeof TRAY_STATUS)[keyof typeof TRAY_STATUS];

export const TRAY_FLYOUT_WIDTH = 224;
export const TRAY_FLYOUT_GAP = 4;
export const TRAY_FLYOUT_MAX_DEPTH = 2;

export type TrayFlyoutSide = 'left' | 'right';

export interface TrayShownInfo {
    flyoutSide: TrayFlyoutSide;
}

export interface TraySession {
    taskId: number;
    taskTitle: string;
    projectName: string;
    durationMs: number;
    runningSince: number | null;
    dailyBaselineMs: number;
}

export interface TrayRecentTask {
    id: number;
    title: string;
    projectName: string;
    durationSeconds: number;
    tracked: boolean;
}

export interface TrayProjectTask {
    id: number;
    title: string;
    tracked: boolean;
}

export interface TrayProject {
    id: number;
    name: string;
    tasks: TrayProjectTask[];
}

export interface TrayMenuState {
    signedIn: boolean;
    status: TrayStatus;
    organizationSlug: string | null;
    session: TraySession | null;
    tasksUnavailable: boolean;
    recent: TrayRecentTask[];
    projects: TrayProject[];
}
