import type { TrackingSnapshot } from './tracking';
import type { TimelineEntry } from './time-entries';
import type { TimeSummary } from './time-summary';

export const CLI_SOCKET_FILE_NAME = 'cli.sock';

export const CLI_COMMAND = {
    STATUS: 'status',
    TASKS: 'tasks',
    START: 'start',
    SWITCH: 'switch',
    STOP: 'stop',
    PAUSE: 'pause',
    RESUME: 'resume',
    HOURS: 'hours',
    ENTRIES: 'entries',
    ADD: 'add',
    EDIT: 'edit'
} as const;

export type CliCommand = (typeof CLI_COMMAND)[keyof typeof CLI_COMMAND];

export const CLI_ERROR_CODE = {
    BAD_REQUEST: 'bad_request',
    SIGNED_OUT: 'signed_out',
    NO_ORGANIZATION: 'no_organization',
    TASK_NOT_FOUND: 'task_not_found',
    TASK_AMBIGUOUS: 'task_ambiguous',
    ENTRY_NOT_FOUND: 'entry_not_found',
    VALIDATION_FAILED: 'validation_failed',
    NOT_TRACKING: 'not_tracking',
    TIMED_OUT: 'timed_out',
    UNSUPPORTED: 'unsupported',
    QUITTING: 'quitting',
    SCREEN_RECORDING_REQUIRED: 'screen_recording_required',
    NETWORK_ERROR: 'network_error',
    FORBIDDEN: 'forbidden',
    UNKNOWN_ERROR: 'unknown_error'
} as const;

export type CliErrorCode = (typeof CLI_ERROR_CODE)[keyof typeof CLI_ERROR_CODE];

export interface CliTaskMatch {
    id: number;
    title: string;
    projectName: string;
    jiraKey: string | null;
}

export type CliTrackingNote = 'already_tracking' | 'resumed';

export interface CliError {
    code: CliErrorCode;
    message?: string;
    fields?: Record<string, string>;
    candidates?: CliTaskMatch[];
}

export interface CliEntryDraft {
    task: string;
    date?: string;
    from: string;
    to: string;
    reason: string;
    overwrite: boolean;
}

export interface CliEntryChanges {
    entryId: number;
    date?: string;
    task?: string;
    from?: string;
    to?: string;
    reason: string;
    overwrite: boolean;
}

export type CliRequest = { organization?: string } & (
    | { command: typeof CLI_COMMAND.STATUS }
    | { command: typeof CLI_COMMAND.TASKS; search?: string }
    | { command: typeof CLI_COMMAND.START; task: string }
    | { command: typeof CLI_COMMAND.SWITCH; task: string }
    | { command: typeof CLI_COMMAND.STOP }
    | { command: typeof CLI_COMMAND.PAUSE }
    | { command: typeof CLI_COMMAND.RESUME }
    | { command: typeof CLI_COMMAND.HOURS }
    | { command: typeof CLI_COMMAND.ENTRIES; date?: string }
    | ({ command: typeof CLI_COMMAND.ADD } & CliEntryDraft)
    | ({ command: typeof CLI_COMMAND.EDIT } & CliEntryChanges)
);

export interface PeriodActivity {
    trackedSeconds: number;
    idleSeconds: number;
    manualSeconds: number;
}

export interface TimeActivity {
    today: PeriodActivity;
    week: PeriodActivity;
    month: PeriodActivity;
}

export interface CliStatus {
    organization: string | null;
    tracking: TrackingSnapshot | null;
    todaySeconds: number | null;
    offline: boolean;
}

export interface CliHours {
    organization: string;
    timezone: string;
    summary: TimeSummary;
    activity: TimeActivity;
}

export interface CliEntries {
    organization: string;
    date: string;
    timezone: string;
    offline: boolean;
    entries: TimelineEntry[];
}

export type CliResult =
    | { kind: 'status'; status: CliStatus }
    | { kind: 'tasks'; tasks: CliTaskMatch[] }
    | { kind: 'tracking'; tracking: TrackingSnapshot | null; note?: CliTrackingNote }
    | { kind: 'hours'; hours: CliHours }
    | { kind: 'entries'; entries: CliEntries }
    | { kind: 'entry'; entry: TimelineEntry; timezone: string };

export type CliResponse = { ok: true; result: CliResult } | { ok: false; error: CliError };
