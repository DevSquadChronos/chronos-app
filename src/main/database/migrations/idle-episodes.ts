export const IDLE_EPISODES_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS idle_episodes (
        client_session_id TEXT PRIMARY KEY,
        episode_id TEXT NOT NULL,
        idle_started_at TEXT NOT NULL,
        created_at TEXT NOT NULL
    )`
];
