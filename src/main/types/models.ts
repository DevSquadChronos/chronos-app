import type { SignInMethod } from '../../contracts/auth';
import type { TrackingStatus, TrackingSyncState } from '../../contracts/tracking';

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

export interface Instant {
    iso: string;
    mono: number;
}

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
    status: TrackingStatus;
    startedAt: string;
    accumulatedMs: number;
    runningSince: number | null;
    runningSinceMono: number | null;
    periods: RunningPeriod[];
    syncState: TrackingSyncState;
    timeEntryId: number | null;
}
