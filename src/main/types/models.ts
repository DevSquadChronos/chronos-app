import type { SignInMethod } from '../../contracts/auth';

export interface Session {
    token: string;
    memberId: string;
    email: string;
    name: string | null;
    avatar: string | null;
    signInMethod: SignInMethod;
    createdAt: string;
}

export interface BackendMember {
    id: string | number;
    email: string;
    name?: string | null;
    avatar?: string | null;
}

export interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}

export interface OrganizationSummary {
    id: number;
    slug: string;
    name: string;
    role: string;
    isCurrent: boolean;
}

export interface WorkspaceTaskProject {
    id: number;
    name: string;
}

export interface WorkspaceTask {
    id: number;
    title: string;
    project: WorkspaceTaskProject;
    trackedSecondsToday: number;
}

export type TrackingStatus = 'running' | 'paused';

export type TrackingSessionStatus = TrackingStatus | 'stopped';

export type TrackingSyncState = 'synced' | 'pending' | 'failed';

export interface RunningPeriod {
    startedAt: string;
    endedAt: string | null;
}

export interface TrackingSession {
    clientSessionId: string;
    memberId: string;
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
    status: TrackingSessionStatus;
    startedAt: string;
    endedAt: string | null;
    accumulatedMs: number;
    runningSince: number | null;
    runningSinceMono: number | null;
    periods: RunningPeriod[];
    syncState: TrackingSyncState;
}

export interface TrackingSnapshot {
    sessionId: string;
    organizationSlug: string;
    task: { id: number; title: string; projectName: string };
    status: TrackingStatus;
    startedAt: string;
    accumulatedMs: number;
    runningSince: number | null;
    syncState: TrackingSyncState;
}

export interface StartTrackingInput {
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
}
