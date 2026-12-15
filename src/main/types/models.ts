import type { SignInMethod } from '@/contracts/auth';
import type { TrackingStatus, TrackingSyncState } from '@/contracts/tracking';

export interface Session {
    token: string;
    userId: string;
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
    language?: string;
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

export interface AcceptedPeriod extends RunningPeriod {
    timeEntryId: number;
}

export interface AwaitingRecordSession {
    clientSessionId: string;
    userId: string;
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
    startedAt: string;
    periods: RunningPeriod[];
    acceptedAt: number;
}

export interface SentTrackingState {
    status: TrackingStatus;
    periods: RunningPeriod[];
}

export interface TrackingSession {
    clientSessionId: string;
    userId: string;
    organizationSlug: string;
    taskId: number;
    taskTitle: string;
    projectName: string;
    status: TrackingStatus;
    startedAt: string;
    durationMs: number;
    runningSince: number | null;
    runningSinceMono: number | null;
    periods: RunningPeriod[];
    syncState: TrackingSyncState;
}
