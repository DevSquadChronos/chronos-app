export const SUSPICIOUS_ACTIVITY_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS suspicious_activity_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        pattern TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        details_json TEXT NOT NULL,
        upload_attempts INTEGER NOT NULL DEFAULT 0,
        integrity TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_suspicious_activity_events_order
        ON suspicious_activity_events(occurred_at)`
];
