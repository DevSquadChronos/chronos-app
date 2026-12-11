export const GIT_REMOTES_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS git_remote_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        action TEXT NOT NULL,
        repository_path TEXT NOT NULL,
        remote_name TEXT NOT NULL,
        url TEXT NOT NULL,
        previous_url TEXT,
        occurred_at TEXT NOT NULL,
        upload_attempts INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS idx_git_remote_events_order
        ON git_remote_events(occurred_at)`
];
