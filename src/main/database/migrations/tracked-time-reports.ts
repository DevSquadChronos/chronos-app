export const TRACKED_TIME_REPORTS_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS tracked_time_reports (
        id TEXT PRIMARY KEY,
        client_session_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        task_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        elapsed_ms INTEGER NOT NULL,
        upload_attempts INTEGER NOT NULL DEFAULT 0,
        integrity TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tracked_time_reports_org
        ON tracked_time_reports(organization_slug)`
];
