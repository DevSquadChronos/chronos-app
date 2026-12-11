export const USB_MIGRATION: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS usb_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        organization_slug TEXT NOT NULL,
        action TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        device_identifier TEXT NOT NULL,
        volume_name TEXT,
        volume_uuid TEXT,
        vendor TEXT,
        model TEXT,
        vendor_id INTEGER,
        product_id INTEGER,
        capacity_bytes INTEGER,
        filesystem TEXT,
        file_snapshot_total INTEGER,
        file_snapshot_truncated INTEGER,
        delivered INTEGER NOT NULL DEFAULT 0,
        upload_attempts INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS idx_usb_events_order
        ON usb_events(occurred_at)`,
    `CREATE TABLE IF NOT EXISTS usb_volume_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL,
        parent_path TEXT NOT NULL,
        name TEXT NOT NULL,
        is_directory INTEGER NOT NULL,
        size_bytes INTEGER
    )`,
    `CREATE INDEX IF NOT EXISTS idx_usb_volume_files_event
        ON usb_volume_files(event_id, id)`
];
