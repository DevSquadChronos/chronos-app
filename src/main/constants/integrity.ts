export const INTEGRITY_FIELDS = {
    tracking_sessions: [
        'client_session_id',
        'organization_slug',
        'user_id',
        'task_id',
        'status',
        'started_at',
        'duration_ms',
        'periods_json'
    ],
    tracked_time_reports: [
        'id',
        'client_session_id',
        'organization_slug',
        'task_id',
        'user_id',
        'captured_at',
        'elapsed_ms'
    ],
    activities: [
        'id',
        'client_session_id',
        'organization_slug',
        'task_id',
        'user_id',
        'captured_at',
        'mouse_activity_percent',
        'keyboard_activity_percent',
        'keystrokes',
        'mouse_movements'
    ],
    screenshots: [
        'id',
        'client_session_id',
        'organization_slug',
        'task_id',
        'user_id',
        'captured_at',
        'display_index',
        'file_path'
    ],
    suspicious_activity_events: [
        'id',
        'user_id',
        'organization_slug',
        'pattern',
        'occurred_at',
        'details_json'
    ]
} as const;

export const INTEGRITY_OPTIONAL_FIELDS: Partial<
    Record<keyof typeof INTEGRITY_FIELDS, readonly string[]>
> = { activities: ['meeting_app'] };

export type IntegrityTable = keyof typeof INTEGRITY_FIELDS;

export const INTEGRITY_ID_COLUMN: Record<IntegrityTable, string> = {
    tracking_sessions: 'client_session_id',
    tracked_time_reports: 'id',
    activities: 'id',
    screenshots: 'id',
    suspicious_activity_events: 'id'
};

export const INTEGRITY_TABLES = Object.keys(INTEGRITY_FIELDS) as IntegrityTable[];
