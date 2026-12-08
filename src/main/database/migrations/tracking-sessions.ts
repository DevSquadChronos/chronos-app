export const TRACKING_SESSIONS_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS tracking_sessions (
        client_session_id TEXT PRIMARY KEY,
        organization_slug TEXT NOT NULL,
        user_id TEXT NOT NULL,
        task_id INTEGER NOT NULL,
        task_title TEXT NOT NULL,
        project_name TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'paused')),
        started_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        periods_json TEXT NOT NULL,
        sync_state TEXT NOT NULL CHECK (sync_state IN ('synced', 'pending', 'failed', 'rejected')),
        is_current INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        integrity TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tracking_sessions_org
        ON tracking_sessions(organization_slug)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tracking_sessions_one_current
        ON tracking_sessions(is_current) WHERE is_current = 1`
];
