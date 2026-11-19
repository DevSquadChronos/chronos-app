import type { SyncFailureKind } from './sync';

export const MEETING_APP = {
    ZOOM: 'zoom',
    MICROSOFT_TEAMS: 'microsoft_teams',
    GOOGLE_MEET: 'google_meet',
    SLACK_HUDDLE: 'slack_huddle',
    DISCORD: 'discord',
    OTHER: 'other'
} as const;

export type MeetingApp = (typeof MEETING_APP)[keyof typeof MEETING_APP];

export interface QueuedActivityReport {
    id: string;
    clientSessionId: string;
    organizationSlug: string;
    taskId: number;
    userId: string;
    capturedAt: string;
    mouseActivityPercent: number;
    keyboardActivityPercent: number;
    keystrokes: number | null;
    mouseMovements: number | null;
    meetingApp: MeetingApp | null;
    uploadAttempts: number;
}

export interface UploadActivityReportResult {
    ok: boolean;
    errorKind?: SyncFailureKind;
}
