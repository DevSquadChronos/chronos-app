import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-db';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

async function loadDb() {
    vi.resetModules();

    return import('@/main/services/db');
}

/** Simulate a db written before migrations were versioned (user_version 0). */
function asUnversioned(db: { exec: (sql: string) => void }) {
    db.exec('PRAGMA user_version = 0');
}

function userVersion(db: { prepare: (sql: string) => { get: () => unknown } }): number {
    return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

describe('db lifecycle', () => {
    beforeEach(() => {
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
    });

    afterEach(() => {
        removeDbFiles();
    });

    it('creates the schema on first open', async () => {
        const { getDb } = await loadDb();

        const db = getDb();
        const tables = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .all()
            .map((row) => row.name);

        expect(tables).toEqual(expect.arrayContaining(['tracking_sessions', 'screenshots']));
    });

    it('creates the idle_episodes table on first open and on an existing db', async () => {
        const first = await loadDb();
        first.getDb();

        const { getDb } = await loadDb();
        const columns = getDb()
            .prepare('PRAGMA table_info(idle_episodes)')
            .all()
            .map((row) => row.name);

        expect(columns).toEqual([
            'client_session_id',
            'episode_id',
            'idle_started_at',
            'created_at'
        ]);
    });

    it('creates the usb queue tables and their indexes', async () => {
        const { getDb } = await loadDb();

        const db = getDb();
        const names = db
            .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'index')")
            .all()
            .map((row) => row.name);

        expect(names).toEqual(
            expect.arrayContaining([
                'usb_events',
                'usb_volume_files',
                'idx_usb_events_order',
                'idx_usb_volume_files_event'
            ])
        );
    });

    it('creates the git remote events queue table and its index', async () => {
        const { getDb } = await loadDb();

        const names = getDb()
            .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'index')")
            .all()
            .map((row) => row.name);

        expect(names).toEqual(
            expect.arrayContaining(['git_remote_events', 'idx_git_remote_events_order'])
        );
    });

    it('creates the suspicious activity events queue table and its index', async () => {
        const { getDb } = await loadDb();

        const names = getDb()
            .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'index')")
            .all()
            .map((row) => row.name);

        expect(names).toEqual(
            expect.arrayContaining([
                'suspicious_activity_events',
                'idx_suspicious_activity_events_order'
            ])
        );
    });

    it('restricts the db file to owner-only permissions', async () => {
        const { getDb } = await loadDb();

        getDb();

        expect(statSync(DB_PATH).mode & 0o777).toBe(0o600);
    });

    it('reapplying migrations against an existing db does not error', async () => {
        const first = await loadDb();
        first.getDb();

        const second = await loadDb();

        expect(() => second.getDb()).not.toThrow();
    });

    it('recovers from a corrupted db file instead of failing to launch', async () => {
        writeFileSync(DB_PATH, 'not a sqlite file');

        const { getDb } = await loadDb();

        expect(() => getDb()).not.toThrow();

        const db = getDb();
        const tables = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .all()
            .map((row) => row.name);

        expect(tables).toEqual(expect.arrayContaining(['tracking_sessions', 'screenshots']));
    });

    it('returns the same connection on repeated calls within one process', async () => {
        const { getDb } = await loadDb();

        expect(getDb()).toBe(getDb());
    });

    it('starts empty — no rows carried over from nothing', async () => {
        const { getDb } = await loadDb();

        const db = getDb();
        const count = db.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get();

        expect(count?.count).toBe(0);
    });

    describe('integrity column', () => {
        const TABLES = [
            'tracking_sessions',
            'screenshots',
            'activities',
            'tracked_time_reports',
            'suspicious_activity_events'
        ];

        function columnsOf(
            db: { prepare: (sql: string) => { all: () => unknown[] } },
            table: string
        ) {
            return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
                (row) => row.name
            );
        }

        it('creates every synced table with an integrity column', async () => {
            const { getDb } = await loadDb();
            const db = getDb();

            for (const table of TABLES) {
                expect(columnsOf(db, table)).toContain('integrity');
            }
        });

        it('adds the column to a pre-existing queue table without dropping its rows', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE tracked_time_reports');
            oldDb.exec(`CREATE TABLE tracked_time_reports (
                id TEXT PRIMARY KEY,
                client_session_id TEXT NOT NULL,
                organization_slug TEXT NOT NULL,
                task_id INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                elapsed_ms INTEGER NOT NULL,
                upload_attempts INTEGER NOT NULL DEFAULT 0
            )`);
            oldDb.exec(`INSERT INTO tracked_time_reports (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                elapsed_ms, upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 60000, 0)`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();

            expect(columnsOf(db, 'tracked_time_reports')).toContain('integrity');
            expect(
                db.prepare('SELECT COUNT(*) AS count FROM tracked_time_reports').get()?.count
            ).toBe(1);
        });

        it('adds the column to a pre-existing tracking_sessions table without dropping its rows', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE tracking_sessions');
            oldDb.exec(`CREATE TABLE tracking_sessions (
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
                updated_at TEXT NOT NULL
            )`);
            oldDb.exec(`INSERT INTO tracking_sessions (
                client_session_id, organization_slug, user_id, task_id, task_title,
                project_name, status, started_at, duration_ms, periods_json, sync_state,
                is_current, updated_at
            ) VALUES ('s1', 'atlas-labs', 'member-1', 501, 'Offline sync', 'Mobile App',
                'paused', '2026-09-04T13:00:00.000Z', 0, '[]', 'pending', 0,
                '2026-09-04T13:00:00.000Z')`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();

            expect(columnsOf(db, 'tracking_sessions')).toContain('integrity');
            expect(db.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get()?.count).toBe(
                1
            );
        });

        it('is idempotent on a table that already has the column', async () => {
            const first = await loadDb();
            first.getDb();

            const second = await loadDb();

            expect(() => second.getDb()).not.toThrow();
        });
    });

    describe('drifted queue table repair (unversioned dbs only)', () => {
        it('drops and recreates a queue table left over with an old column shape (regression: CREATE TABLE IF NOT EXISTS is a no-op against it)', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE activities');
            oldDb.exec(`CREATE TABLE activities (
                id TEXT PRIMARY KEY,
                client_session_id TEXT NOT NULL,
                organization_slug TEXT NOT NULL,
                task_id INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                upload_attempts INTEGER NOT NULL DEFAULT 0
            )`);
            oldDb.exec(`INSERT INTO activities (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 0)`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(activities)').all() as {
                    name: string;
                }[]
            ).map((row) => row.name);

            expect(columns).toEqual(
                expect.arrayContaining(['mouse_activity_percent', 'keyboard_activity_percent'])
            );
            expect(db.prepare('SELECT COUNT(*) AS count FROM activities').get()?.count).toBe(0);
        });

        it('drops and recreates a queue table left over with the pre-DTT-185 single-percent column (regression: the combined activity_percent shape used to be current)', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE activities');
            oldDb.exec(`CREATE TABLE activities (
                id TEXT PRIMARY KEY,
                client_session_id TEXT NOT NULL,
                organization_slug TEXT NOT NULL,
                task_id INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                activity_percent INTEGER NOT NULL,
                upload_attempts INTEGER NOT NULL DEFAULT 0
            )`);
            oldDb.exec(`INSERT INTO activities (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                activity_percent, upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 40, 0)`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(activities)').all() as {
                    name: string;
                }[]
            ).map((row) => row.name);

            expect(columns).toEqual(
                expect.arrayContaining(['mouse_activity_percent', 'keyboard_activity_percent'])
            );
            expect(columns).not.toContain('activity_percent');
            expect(db.prepare('SELECT COUNT(*) AS count FROM activities').get()?.count).toBe(0);
        });

        it('adds the meeting app column to an activities table from before it existed and keeps its queued rows', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE activities');
            oldDb.exec(`CREATE TABLE activities (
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
                upload_attempts INTEGER NOT NULL DEFAULT 0,
                integrity TEXT
            )`);
            oldDb.exec(`INSERT INTO activities (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                mouse_activity_percent, keyboard_activity_percent, upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 40, 25, 0)`);

            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(activities)').all() as { name: string }[]
            ).map((row) => row.name);

            expect(columns).toContain('meeting_app');
            expect(db.prepare('SELECT id, meeting_app FROM activities').all()).toEqual([
                expect.objectContaining({ id: 'r1', meeting_app: null })
            ]);
        });

        it('leaves an up-to-date queue table and its rows untouched', async () => {
            const first = await loadDb();
            const db1 = first.getDb();

            db1.exec(`INSERT INTO activities (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                mouse_activity_percent, keyboard_activity_percent, upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 40, 25, 0)`);

            const second = await loadDb();
            const db2 = second.getDb();

            expect(db2.prepare('SELECT COUNT(*) AS count FROM activities').get()?.count).toBe(1);
        });

        it('drops and recreates a drifted usb_events table', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE usb_events');
            oldDb.exec(`CREATE TABLE usb_events (
                id TEXT PRIMARY KEY,
                action TEXT NOT NULL
            )`);
            oldDb.exec(`INSERT INTO usb_events (id, action) VALUES ('e1', 'connected')`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(usb_events)').all() as { name: string }[]
            ).map((row) => row.name);

            expect(columns).toEqual(expect.arrayContaining(['device_identifier', 'delivered']));
            expect(db.prepare('SELECT COUNT(*) AS count FROM usb_events').get()?.count).toBe(0);
        });

        it('drops and recreates a drifted usb_volume_files table', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE usb_volume_files');
            oldDb.exec(`CREATE TABLE usb_volume_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_id TEXT NOT NULL
            )`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(usb_volume_files)').all() as { name: string }[]
            ).map((row) => row.name);

            expect(columns).toEqual(
                expect.arrayContaining(['parent_path', 'name', 'is_directory', 'size_bytes'])
            );
        });

        it('drops and recreates a drifted git_remote_events table', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE git_remote_events');
            oldDb.exec(`CREATE TABLE git_remote_events (
                id TEXT PRIMARY KEY,
                action TEXT NOT NULL
            )`);
            oldDb.exec(`INSERT INTO git_remote_events (id, action) VALUES ('e1', 'added')`);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(git_remote_events)').all() as { name: string }[]
            ).map((row) => row.name);

            expect(columns).toEqual(
                expect.arrayContaining(['repository_path', 'remote_name', 'previous_url'])
            );
            expect(db.prepare('SELECT COUNT(*) AS count FROM git_remote_events').get()?.count).toBe(
                0
            );
        });

        it('drops and recreates a drifted suspicious_activity_events table', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE suspicious_activity_events');
            oldDb.exec(`CREATE TABLE suspicious_activity_events (
                id TEXT PRIMARY KEY,
                pattern TEXT NOT NULL
            )`);
            oldDb.exec(
                `INSERT INTO suspicious_activity_events (id, pattern) VALUES ('e1', 'suspicious_command')`
            );
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();
            const columns = (
                db.prepare('PRAGMA table_info(suspicious_activity_events)').all() as {
                    name: string;
                }[]
            ).map((row) => row.name);

            expect(columns).toEqual(
                expect.arrayContaining(['details_json', 'upload_attempts', 'integrity'])
            );
            expect(
                db.prepare('SELECT COUNT(*) AS count FROM suspicious_activity_events').get()?.count
            ).toBe(0);
        });

        it('never touches tracking_sessions, even on a hypothetical drift', async () => {
            const { getDb } = await loadDb();
            const db = getDb();

            db.exec(`INSERT INTO tracking_sessions (
                client_session_id, organization_slug, user_id, task_id, task_title,
                project_name, status, started_at, duration_ms, periods_json, sync_state,
                is_current, updated_at
            ) VALUES ('s1', 'atlas-labs', 'member-1', 501, 'Offline sync', 'Mobile App',
                'running', '2026-09-04T13:00:00.000Z', 0, '[]', 'pending', 1,
                '2026-09-04T13:00:00.000Z')`);

            const second = await loadDb();
            const reopened = second.getDb();

            expect(
                reopened.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get()?.count
            ).toBe(1);
        });
    });

    describe('versioned migrations', () => {
        const SESSION_INSERT = `INSERT INTO tracking_sessions (
            client_session_id, organization_slug, user_id, task_id, task_title,
            project_name, status, started_at, duration_ms, periods_json, sync_state,
            is_current, updated_at
        ) VALUES ('s1', 'atlas-labs', 'member-1', 501, 'Offline sync', 'Mobile App',
            'paused', '2026-09-04T13:00:00.000Z', 0, '[]', 'pending', 0,
            '2026-09-04T13:00:00.000Z')`;

        function sessionCount(db: { prepare: (sql: string) => { get: () => unknown } }) {
            return (
                db.prepare('SELECT COUNT(*) AS count FROM tracking_sessions').get() as {
                    count: number;
                }
            ).count;
        }

        function withSteps(steps: { version: number; statements: string[] }[]) {
            vi.doMock('@/main/database/migrations', async (importOriginal) => ({
                ...(await importOriginal<object>()),
                MIGRATIONS: steps
            }));
        }

        afterEach(() => {
            vi.doUnmock('@/main/database/migrations');
        });

        it('numbers its steps consecutively after the baseline', async () => {
            const { BASELINE_VERSION, MIGRATIONS } = await import('@/main/database/migrations');

            MIGRATIONS.forEach((step, index) => {
                expect(step.version).toBe(BASELINE_VERSION + index + 1);
            });
        });

        it('stamps a fresh db with the latest schema version', async () => {
            const { BASELINE_VERSION, MIGRATIONS } = await import('@/main/database/migrations');
            const { getDb } = await loadDb();

            expect(userVersion(getDb())).toBe(MIGRATIONS.at(-1)?.version ?? BASELINE_VERSION);
        });

        it('brings a db from before versioning to the baseline without losing its rows', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec(SESSION_INSERT);
            asUnversioned(oldDb);

            const second = await loadDb();
            const db = second.getDb();

            expect(userVersion(db)).toBeGreaterThanOrEqual(1);
            expect(sessionCount(db)).toBe(1);
        });

        it('never drops a queue table once the db is versioned', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec('DROP TABLE activities');
            oldDb.exec(`CREATE TABLE activities (
                id TEXT PRIMARY KEY,
                client_session_id TEXT NOT NULL,
                organization_slug TEXT NOT NULL,
                task_id INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                upload_attempts INTEGER NOT NULL DEFAULT 0
            )`);
            oldDb.exec(`INSERT INTO activities (
                id, client_session_id, organization_slug, task_id, user_id, captured_at,
                upload_attempts
            ) VALUES ('r1', 's1', 'atlas-labs', 501, 'member-1', '2026-09-04T13:00:00.000Z', 0)`);

            const second = await loadDb();
            const db = second.getDb();

            expect(db.prepare('SELECT COUNT(*) AS count FROM activities').get()?.count).toBe(1);
        });

        it('applies each pending step once, in order, keeping the rows (an app update)', async () => {
            const first = await loadDb();

            first.getDb().exec(SESSION_INSERT);

            withSteps([
                { version: 2, statements: ['ALTER TABLE tracking_sessions ADD COLUMN note TEXT'] },
                { version: 3, statements: ["UPDATE tracking_sessions SET note = 'migrated'"] }
            ]);

            const updated = await loadDb();
            const db = updated.getDb();

            expect(userVersion(db)).toBe(3);
            expect(sessionCount(db)).toBe(1);
            expect(db.prepare('SELECT note FROM tracking_sessions').get()?.note).toBe('migrated');

            // A second ALTER would throw "duplicate column": reopening proves each step ran once.
            const reopened = await loadDb();

            expect(() => reopened.getDb()).not.toThrow();
            expect(userVersion(reopened.getDb())).toBe(3);
        });

        it('keeps the data and stops at the last good version when a step fails', async () => {
            const first = await loadDb();

            first.getDb().exec(SESSION_INSERT);

            withSteps([
                { version: 2, statements: ['ALTER TABLE tracking_sessions ADD COLUMN note TEXT'] },
                {
                    version: 3,
                    statements: [
                        'ALTER TABLE tracking_sessions ADD COLUMN extra TEXT',
                        'NOT VALID SQL'
                    ]
                }
            ]);

            const updated = await loadDb();
            let db: ReturnType<typeof updated.getDb> | undefined;

            expect(() => {
                db = updated.getDb();
            }).not.toThrow();
            expect(userVersion(db!)).toBe(2);
            expect(sessionCount(db!)).toBe(1);

            const columns = (
                db!.prepare('PRAGMA table_info(tracking_sessions)').all() as { name: string }[]
            ).map((row) => row.name);

            expect(columns).toContain('note');
            expect(columns).not.toContain('extra');
        });

        it('leaves a db written by a newer app version alone', async () => {
            const first = await loadDb();
            const oldDb = first.getDb();

            oldDb.exec(SESSION_INSERT);
            oldDb.exec('PRAGMA user_version = 99');

            const second = await loadDb();
            const db = second.getDb();

            expect(userVersion(db)).toBe(99);
            expect(sessionCount(db)).toBe(1);
        });
    });
});
