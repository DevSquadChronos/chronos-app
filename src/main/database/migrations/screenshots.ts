export const SCREENSHOTS_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS screenshots (
        id TEXT PRIMARY KEY,
        client_session_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        task_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        display_index INTEGER NOT NULL,
        file_path TEXT NOT NULL,
        upload_attempts INTEGER NOT NULL DEFAULT 0,
        integrity TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_screenshots_org
        ON screenshots(organization_slug)`
];
