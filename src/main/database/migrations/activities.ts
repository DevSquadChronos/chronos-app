export const ACTIVITIES_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        client_session_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        task_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        mouse_activity_percent INTEGER NOT NULL,
        keyboard_activity_percent INTEGER NOT NULL,
        keystrokes INTEGER,
        mouse_movements INTEGER,
        meeting_app TEXT,
        upload_attempts INTEGER NOT NULL DEFAULT 0,
        integrity TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_activities_org
        ON activities(organization_slug)`
];
