import { chmodSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import { INTEGRITY_TABLES } from '@/main/constants/integrity';
import { BASELINE_SCHEMA, BASELINE_VERSION, MIGRATIONS } from '@/main/database/migrations';

const DB_FILE_NAME = 'chronos.sqlite3';
const SIDECAR_SUFFIXES = ['-wal', '-shm'];
const FILE_MODE = 0o600;

const REPAIRABLE_QUEUE_TABLES: Record<string, readonly string[]> = {
    screenshots: [
        'id',
        'client_session_id',
        'organization_slug',
        'task_id',
        'user_id',
        'captured_at',
        'display_index',
        'file_path',
        'upload_attempts',
        'integrity'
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
        'mouse_movements',
        'meeting_app',
        'upload_attempts',
        'integrity'
    ],
    usb_events: [
        'id',
        'user_id',
        'organization_slug',
        'action',
        'occurred_at',
        'device_identifier',
        'volume_name',
        'volume_uuid',
        'vendor',
        'model',
        'vendor_id',
        'product_id',
        'capacity_bytes',
        'filesystem',
        'file_snapshot_total',
        'file_snapshot_truncated',
        'delivered',
        'upload_attempts'
    ],
    usb_volume_files: ['id', 'event_id', 'parent_path', 'name', 'is_directory', 'size_bytes'],
    tracked_time_reports: [
        'id',
        'client_session_id',
        'organization_slug',
        'task_id',
        'user_id',
        'captured_at',
        'elapsed_ms',
        'upload_attempts',
        'integrity'
    ],
    git_remote_events: [
        'id',
        'user_id',
        'organization_slug',
        'action',
        'repository_path',
        'remote_name',
        'url',
        'previous_url',
        'occurred_at',
        'upload_attempts'
    ],
    suspicious_activity_events: [
        'id',
        'user_id',
        'organization_slug',
        'pattern',
        'occurred_at',
        'details_json',
        'upload_attempts',
        'integrity'
    ]
};

const LATER_COLUMNS = [{ table: 'activities', column: 'meeting_app', definition: 'TEXT' }] as const;

let db: DatabaseSync | null = null;

function dbPath(): string {
    return join(app.getPath('userData'), DB_FILE_NAME);
}

function sidecarPaths(path: string): string[] {
    return SIDECAR_SUFFIXES.map((suffix) => `${path}${suffix}`);
}

function restrictPermissions(path: string): void {
    for (const candidate of [path, ...sidecarPaths(path)]) {
        if (!existsSync(candidate)) {
            continue;
        }

        try {
            chmodSync(candidate, FILE_MODE);
        } catch (error) {
            console.error('[db] failed to restrict permissions on', candidate, error);
        }
    }
}

function deleteDbFiles(path: string): void {
    for (const candidate of [path, ...sidecarPaths(path)]) {
        try {
            rmSync(candidate, { force: true });
        } catch (error) {
            console.error('[db] failed to remove', candidate, error);
        }
    }
}

function tableColumns(instance: DatabaseSync, table: string): string[] {
    return (instance.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
        (row) => row.name
    );
}

function addIntegrityColumns(instance: DatabaseSync): void {
    for (const table of INTEGRITY_TABLES) {
        const columns = tableColumns(instance, table);

        if (columns.length === 0 || columns.includes('integrity')) {
            continue;
        }

        instance.exec(`ALTER TABLE ${table} ADD COLUMN integrity TEXT`);
    }
}

function addLaterColumns(instance: DatabaseSync): void {
    for (const { table, column, definition } of LATER_COLUMNS) {
        const columns = tableColumns(instance, table);

        if (columns.length === 0 || columns.includes(column)) {
            continue;
        }

        instance.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}

function repairDriftedQueueTables(instance: DatabaseSync): void {
    for (const [table, expectedColumns] of Object.entries(REPAIRABLE_QUEUE_TABLES)) {
        const actualColumns = tableColumns(instance, table);

        if (actualColumns.length === 0) {
            continue;
        }

        const matches =
            actualColumns.length === expectedColumns.length &&
            expectedColumns.every((column) => actualColumns.includes(column));

        if (matches) {
            continue;
        }

        console.warn(
            '[db] dropping',
            table,
            'to apply a schema change — local queue only, nothing lost but an unsynced retry'
        );
        instance.exec(`DROP TABLE ${table}`);
    }
}

function userVersion(instance: DatabaseSync): number {
    return (instance.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

/** Run `apply` and stamp `version` atomically: a failure leaves the db as it was. */
function stampVersion(instance: DatabaseSync, version: number, apply: () => void): void {
    instance.exec('BEGIN');

    try {
        apply();
        instance.exec(`PRAGMA user_version = ${version}`);
        instance.exec('COMMIT');
    } catch (error) {
        instance.exec('ROLLBACK');

        throw error;
    }
}

// A db from before versioning can hold any older shape, so the baseline still
// carries the repairs that used to run on every start. Once stamped, they never
// run again: later changes are steps that keep their rows.
function applyBaseline(instance: DatabaseSync): void {
    stampVersion(instance, BASELINE_VERSION, () => {
        addIntegrityColumns(instance);
        addLaterColumns(instance);
        repairDriftedQueueTables(instance);

        for (const statement of BASELINE_SCHEMA) {
            instance.exec(statement);
        }
    });
}

// A failed step is rolled back and the db stays on the last version that applied,
// rows intact — never recreated empty, which would drop what an update was
// carrying. The next release can ship a fixed step.
function applyMigrations(instance: DatabaseSync): void {
    let version = userVersion(instance);

    for (const step of MIGRATIONS) {
        if (step.version <= version) {
            continue;
        }

        try {
            stampVersion(instance, step.version, () => {
                for (const statement of step.statements) {
                    instance.exec(statement);
                }
            });
            version = step.version;
        } catch (error) {
            console.error('[db] migration', step.version, 'failed; staying on', version, error);

            return;
        }
    }
}

function open(path: string): DatabaseSync {
    const instance = new DatabaseSync(path);

    instance.exec('PRAGMA journal_mode = WAL');
    instance.exec('PRAGMA synchronous = FULL');

    if (userVersion(instance) < BASELINE_VERSION) {
        applyBaseline(instance);
    }

    applyMigrations(instance);

    return instance;
}

export function getDb(): DatabaseSync {
    if (db) {
        return db;
    }

    const path = dbPath();

    try {
        db = open(path);
    } catch (error) {
        console.error('[db] failed to open or migrate, recreating empty', error);
        deleteDbFiles(path);
        db = open(path);
    }

    restrictPermissions(path);

    return db;
}
