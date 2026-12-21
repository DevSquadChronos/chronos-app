import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA_DIR = '/tmp/chronos-app-test-integrity';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');

const reverse = (value: string) => value.split('').reverse().join('');
const safeStorage = {
    isEncryptionAvailable: vi.fn(),
    encryptString: vi.fn((value: string) => Buffer.from(reverse(value))),
    decryptString: vi.fn((value: Buffer) => reverse(value.toString())),
    getSelectedStorageBackend: vi.fn()
};

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) },
    safeStorage
}));

async function load() {
    vi.resetModules();
    const integrity = await import('@/main/services/integrity');
    const { getDb } = await import('@/main/services/db');

    return { integrity, db: getDb() };
}

const REPORT = {
    id: 'r1',
    client_session_id: 's1',
    organization_slug: 'atlas-labs',
    task_id: 501,
    user_id: 'member-1',
    captured_at: '2026-09-04T13:00:00.000Z',
    elapsed_ms: 60_000
};

const SESSION = {
    client_session_id: 's1',
    organization_slug: 'atlas-labs',
    user_id: 'member-1',
    task_id: 501,
    status: 'paused',
    started_at: '2026-09-04T13:00:00.000Z',
    duration_ms: 3_000_000,
    periods_json: '[{"startedAt":"2026-09-04T13:00:00.000Z","endedAt":"2026-09-04T13:50:00.000Z"}]'
};

function removeFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }

    rmSync(join(USER_DATA_DIR, 'integrity-key.dat'), { recursive: true, force: true });
}

describe('row integrity', () => {
    beforeEach(() => {
        mkdirSync(USER_DATA_DIR, { recursive: true });
        removeFiles();
        safeStorage.isEncryptionAvailable.mockReturnValue(true);
        safeStorage.getSelectedStorageBackend.mockReturnValue('unknown');
        safeStorage.encryptString.mockClear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        removeFiles();
    });

    it('seals a row into a hex mac and accepts it back', async () => {
        const { integrity } = await load();

        const mac = integrity.sealRow('tracked_time_reports', REPORT);

        expect(mac).toMatch(/^[0-9a-f]{64}$/);
        expect(integrity.isRowIntact('tracked_time_reports', { ...REPORT, integrity: mac })).toBe(
            true
        );
    });

    it('is deterministic for the same row', async () => {
        const { integrity } = await load();

        expect(integrity.sealRow('tracked_time_reports', REPORT)).toBe(
            integrity.sealRow('tracked_time_reports', REPORT)
        );
    });

    it.each([
        ['elapsed_ms', 3_600_000],
        ['captured_at', '2026-09-04T14:00:00.000Z'],
        ['task_id', 999],
        ['user_id', 'member-2'],
        ['id', 'r2']
    ])('rejects a row whose %s was edited', async (column, value) => {
        const { integrity } = await load();
        const mac = integrity.sealRow('tracked_time_reports', REPORT);

        expect(
            integrity.isRowIntact('tracked_time_reports', {
                ...REPORT,
                [column]: value,
                integrity: mac
            })
        ).toBe(false);
    });

    it('rejects a row with no integrity value once a key exists', async () => {
        const { integrity } = await load();
        integrity.sealRow('tracked_time_reports', REPORT);

        expect(integrity.isRowIntact('tracked_time_reports', { ...REPORT, integrity: null })).toBe(
            false
        );
    });

    it('binds a mac to its table', async () => {
        const { integrity } = await load();
        const mac = integrity.sealRow('tracked_time_reports', REPORT);

        expect(integrity.sealRow('activities', { ...REPORT })).not.toBe(mac);
    });

    it('ignores columns that are not part of the synced content', async () => {
        const { integrity } = await load();
        const mac = integrity.sealRow('tracked_time_reports', REPORT);

        expect(
            integrity.isRowIntact('tracked_time_reports', {
                ...REPORT,
                upload_attempts: 7,
                integrity: mac
            })
        ).toBe(true);
    });

    it('covers session periods and duration', async () => {
        const { integrity } = await load();
        const mac = integrity.sealRow('tracking_sessions', SESSION);

        expect(integrity.isRowIntact('tracking_sessions', { ...SESSION, integrity: mac })).toBe(
            true
        );
        expect(
            integrity.isRowIntact('tracking_sessions', {
                ...SESSION,
                duration_ms: 9_000_000,
                integrity: mac
            })
        ).toBe(false);
        expect(
            integrity.isRowIntact('tracking_sessions', {
                ...SESSION,
                periods_json: '[{"startedAt":"2026-09-04T09:00:00.000Z","endedAt":null}]',
                integrity: mac
            })
        ).toBe(false);
    });

    it('does not cover the sync bookkeeping of a session', async () => {
        const { integrity } = await load();
        const mac = integrity.sealRow('tracking_sessions', SESSION);

        expect(
            integrity.isRowIntact('tracking_sessions', {
                ...SESSION,
                sync_state: 'synced',
                is_current: 0,
                updated_at: 'later',
                integrity: mac
            })
        ).toBe(true);
    });

    it('keeps the same key across restarts and stores it encrypted', async () => {
        const first = await load();
        const mac = first.integrity.sealRow('tracked_time_reports', REPORT);

        const second = await load();

        expect(existsSync(join(USER_DATA_DIR, 'integrity-key.dat'))).toBe(true);
        expect(second.integrity.sealRow('tracked_time_reports', REPORT)).toBe(mac);
        expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);
    });

    describe('without secure storage', () => {
        beforeEach(() => {
            safeStorage.isEncryptionAvailable.mockReturnValue(false);
        });

        it('cannot seal and does not enforce', async () => {
            const { integrity } = await load();

            expect(integrity.sealRow('tracked_time_reports', REPORT)).toBeNull();
            expect(
                integrity.isRowIntact('tracked_time_reports', { ...REPORT, integrity: null })
            ).toBe(true);
            expect(existsSync(join(USER_DATA_DIR, 'integrity-key.dat'))).toBe(false);
        });

        it('treats the linux basic_text backend the same way', async () => {
            safeStorage.isEncryptionAvailable.mockReturnValue(true);
            safeStorage.getSelectedStorageBackend.mockReturnValue('basic_text');
            const original = process.platform;
            Object.defineProperty(process, 'platform', { value: 'linux' });

            try {
                const { integrity } = await load();

                expect(integrity.sealRow('tracked_time_reports', REPORT)).toBeNull();
            } finally {
                Object.defineProperty(process, 'platform', { value: original });
            }
        });
    });

    describe('rows that predate the key', () => {
        function insertUnsealedReport(db: Awaited<ReturnType<typeof load>>['db'], id: string) {
            db.prepare(
                `INSERT INTO tracked_time_reports (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, elapsed_ms, upload_attempts
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
            ).run(
                id,
                REPORT.client_session_id,
                REPORT.organization_slug,
                REPORT.task_id,
                REPORT.user_id,
                REPORT.captured_at,
                REPORT.elapsed_ms
            );
        }

        function read(db: Awaited<ReturnType<typeof load>>['db'], id: string) {
            return db.prepare('SELECT * FROM tracked_time_reports WHERE id = ?').get(id) as Record<
                string,
                unknown
            >;
        }

        it('seals existing unsealed rows when the key is first created', async () => {
            const { integrity, db } = await load();
            insertUnsealedReport(db, 'legacy-1');

            integrity.sealRow('tracked_time_reports', REPORT);

            expect(integrity.isRowIntact('tracked_time_reports', read(db, 'legacy-1'))).toBe(true);
            expect(read(db, 'legacy-1').integrity).toMatch(/^[0-9a-f]{64}$/);
        });

        it('seals legacy sessions too', async () => {
            const { integrity, db } = await load();
            db.prepare(
                `INSERT INTO tracking_sessions (
                    client_session_id, organization_slug, user_id, task_id, task_title,
                    project_name, status, started_at, duration_ms, periods_json, sync_state,
                    is_current, updated_at
                ) VALUES (?, ?, ?, ?, 'Offline sync', 'Mobile App', ?, ?, ?, ?, 'pending', 0, ?)`
            ).run(
                SESSION.client_session_id,
                SESSION.organization_slug,
                SESSION.user_id,
                SESSION.task_id,
                SESSION.status,
                SESSION.started_at,
                SESSION.duration_ms,
                SESSION.periods_json,
                SESSION.started_at
            );

            integrity.sealRow('tracked_time_reports', REPORT);

            const row = db.prepare('SELECT * FROM tracking_sessions').get() as Record<
                string,
                unknown
            >;

            expect(integrity.isRowIntact('tracking_sessions', row)).toBe(true);
        });

        it('does not seal an unsealed row that appears after the key exists', async () => {
            const { integrity, db } = await load();
            integrity.sealRow('tracked_time_reports', REPORT);
            insertUnsealedReport(db, 'forged-1');

            integrity.sealRow('tracked_time_reports', { ...REPORT, id: 'r9' });

            expect(read(db, 'forged-1').integrity).toBeNull();
            expect(integrity.isRowIntact('tracked_time_reports', read(db, 'forged-1'))).toBe(false);
        });

        it('leaves a row with a wrong mac untouched when sealing legacy rows', async () => {
            const { integrity, db } = await load();
            insertUnsealedReport(db, 'edited-1');
            db.prepare('UPDATE tracked_time_reports SET integrity = ? WHERE id = ?').run(
                'not-a-real-mac',
                'edited-1'
            );

            integrity.sealRow('tracked_time_reports', REPORT);

            expect(read(db, 'edited-1').integrity).toBe('not-a-real-mac');
            expect(integrity.isRowIntact('tracked_time_reports', read(db, 'edited-1'))).toBe(false);
        });
    });

    describe('intactRows', () => {
        function insertReport(
            db: Awaited<ReturnType<typeof load>>['db'],
            id: string,
            integrity: string | null
        ) {
            db.prepare(
                `INSERT INTO tracked_time_reports (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, elapsed_ms, upload_attempts, integrity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
            ).run(
                id,
                REPORT.client_session_id,
                REPORT.organization_slug,
                REPORT.task_id,
                REPORT.user_id,
                REPORT.captured_at,
                REPORT.elapsed_ms,
                integrity
            );
        }

        function allReports(db: Awaited<ReturnType<typeof load>>['db']) {
            return db.prepare('SELECT * FROM tracked_time_reports ORDER BY id').all();
        }

        it('keeps intact rows and deletes edited ones from the database, logging each once', async () => {
            const { integrity, db } = await load();
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});

            insertReport(
                db,
                'r1',
                integrity.sealRow('tracked_time_reports', { ...REPORT, id: 'r1' })
            );
            insertReport(
                db,
                'r2',
                integrity.sealRow('tracked_time_reports', { ...REPORT, id: 'r2' })
            );
            db.exec(`UPDATE tracked_time_reports SET elapsed_ms = 1 WHERE id = 'r2'`);

            const kept = integrity.intactRows('tracked_time_reports', allReports(db));

            expect(kept.map((row) => (row as { id: string }).id)).toEqual(['r1']);
            expect(allReports(db).map((row) => (row as { id: string }).id)).toEqual(['r1']);
            expect(error).toHaveBeenCalledTimes(1);
            expect(error.mock.calls[0].join(' ')).toContain('[integrity]');
            expect(error.mock.calls[0].join(' ')).toContain('r2');
        });

        it('deletes a row that has no integrity value once a key exists', async () => {
            const { integrity, db } = await load();
            vi.spyOn(console, 'error').mockImplementation(() => {});

            integrity.sealRow('tracked_time_reports', REPORT);
            insertReport(db, 'forged', null);

            integrity.intactRows('tracked_time_reports', allReports(db));

            expect(allReports(db)).toHaveLength(0);
        });

        it('hands each discarded row to the caller for cleanup', async () => {
            const { integrity, db } = await load();
            vi.spyOn(console, 'error').mockImplementation(() => {});
            const onDiscard = vi.fn();

            integrity.sealRow('tracked_time_reports', REPORT);
            insertReport(db, 'forged', 'bad-mac');

            integrity.intactRows('tracked_time_reports', allReports(db), onDiscard);

            expect(onDiscard).toHaveBeenCalledTimes(1);
            expect(onDiscard.mock.calls[0][0]).toMatchObject({ id: 'forged' });
        });

        it('deletes an edited session by its client session id', async () => {
            const { integrity, db } = await load();
            vi.spyOn(console, 'error').mockImplementation(() => {});

            db.prepare(
                `INSERT INTO tracking_sessions (
                    client_session_id, organization_slug, user_id, task_id, task_title,
                    project_name, status, started_at, duration_ms, periods_json, sync_state,
                    is_current, updated_at, integrity
                ) VALUES (?, ?, ?, ?, 'Offline sync', 'Mobile App', ?, ?, ?, ?, 'pending', 0, ?, ?)`
            ).run(
                SESSION.client_session_id,
                SESSION.organization_slug,
                SESSION.user_id,
                SESSION.task_id,
                SESSION.status,
                SESSION.started_at,
                SESSION.duration_ms,
                SESSION.periods_json,
                SESSION.started_at,
                integrity.sealRow('tracking_sessions', { ...SESSION, duration_ms: 1 })
            );

            const rows = db.prepare('SELECT * FROM tracking_sessions').all();

            expect(integrity.intactRows('tracking_sessions', rows)).toHaveLength(0);
            expect(db.prepare('SELECT COUNT(*) AS n FROM tracking_sessions').get()?.n).toBe(0);
        });

        it('never logs row content', async () => {
            const { integrity, db } = await load();
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});

            integrity.sealRow('tracked_time_reports', REPORT);
            db.prepare(
                `INSERT INTO tracked_time_reports (
                    id, client_session_id, organization_slug, task_id, user_id,
                    captured_at, elapsed_ms, upload_attempts, integrity
                ) VALUES ('r5', 's1', 'atlas-labs', 501, 'member-1', 'x', 123456789, 0, 'bad')`
            ).run();

            integrity.intactRows('tracked_time_reports', allReports(db));

            expect(error.mock.calls.flat().join(' ')).not.toContain('123456789');
        });
    });

    describe('activity meeting app', () => {
        const ACTIVITY = {
            id: 'a1',
            client_session_id: 's1',
            organization_slug: 'atlas-labs',
            task_id: 501,
            user_id: 'member-1',
            captured_at: '2026-09-04T13:00:00.000Z',
            mouse_activity_percent: 0,
            keyboard_activity_percent: 0,
            keystrokes: 0,
            mouse_movements: 0
        };

        it('reads a row sealed before the meeting app existed as intact once the column is null', async () => {
            const { integrity, db } = await load();
            const legacyMac = integrity.sealRow('activities', ACTIVITY);

            db.prepare(
                `INSERT INTO activities (
                    id, client_session_id, organization_slug, task_id, user_id, captured_at,
                    mouse_activity_percent, keyboard_activity_percent, keystrokes, mouse_movements,
                    upload_attempts, integrity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
            ).run(
                ACTIVITY.id,
                ACTIVITY.client_session_id,
                ACTIVITY.organization_slug,
                ACTIVITY.task_id,
                ACTIVITY.user_id,
                ACTIVITY.captured_at,
                ACTIVITY.mouse_activity_percent,
                ACTIVITY.keyboard_activity_percent,
                ACTIVITY.keystrokes,
                ACTIVITY.mouse_movements,
                legacyMac
            );

            const stored = db.prepare('SELECT * FROM activities').all();

            expect(stored).toHaveLength(1);
            expect(integrity.isRowIntact('activities', stored[0])).toBe(true);
            expect(integrity.sealRow('activities', { ...ACTIVITY, meeting_app: null })).toBe(
                legacyMac
            );
        });

        it('rejects a sealed row whose meeting app was added after sealing', async () => {
            const { integrity } = await load();
            const mac = integrity.sealRow('activities', { ...ACTIVITY, meeting_app: null });

            expect(
                integrity.isRowIntact('activities', {
                    ...ACTIVITY,
                    meeting_app: 'zoom',
                    integrity: mac
                })
            ).toBe(false);
        });

        it.each([
            ['removed', null],
            ['changed', 'microsoft_teams']
        ])('rejects a sealed row whose meeting app was %s', async (_edit, value) => {
            const { integrity } = await load();
            const mac = integrity.sealRow('activities', { ...ACTIVITY, meeting_app: 'zoom' });

            expect(
                integrity.isRowIntact('activities', {
                    ...ACTIVITY,
                    meeting_app: value,
                    integrity: mac
                })
            ).toBe(false);
        });

        it('accepts a sealed row with a meeting app that was not touched', async () => {
            const { integrity } = await load();
            const row = { ...ACTIVITY, meeting_app: 'zoom' };

            expect(
                integrity.isRowIntact('activities', {
                    ...row,
                    integrity: integrity.sealRow('activities', row)
                })
            ).toBe(true);
        });
    });
});

describe('integrity key store', () => {
    const KEY_PATH = join(USER_DATA_DIR, 'integrity-key.dat');

    async function loadKeyStore() {
        vi.resetModules();

        return import('@/main/services/integrity/key-store');
    }

    beforeEach(() => {
        mkdirSync(USER_DATA_DIR, { recursive: true });
        removeFiles();
        safeStorage.isEncryptionAvailable.mockReturnValue(true);
        safeStorage.getSelectedStorageBackend.mockReturnValue('unknown');
        safeStorage.decryptString.mockImplementation((value: Buffer) => reverse(value.toString()));
    });

    afterEach(() => {
        vi.restoreAllMocks();
        removeFiles();
    });

    it('creates a 32-byte key and reads back the same key', async () => {
        const keyStore = await loadKeyStore();

        const created = keyStore.createIntegrityKey();

        expect(created).toHaveLength(32);
        expect(keyStore.readIntegrityKey()).toEqual(created);
    });

    it('returns null when the stored key cannot be decrypted', async () => {
        const keyStore = await loadKeyStore();
        keyStore.createIntegrityKey();
        safeStorage.decryptString.mockImplementationOnce(() => {
            throw new Error('decrypt failed');
        });

        expect(keyStore.readIntegrityKey()).toBeNull();
    });

    it('returns null when the stored key is not 32 bytes long', async () => {
        const keyStore = await loadKeyStore();
        writeFileSync(KEY_PATH, 'unused');
        safeStorage.decryptString.mockReturnValueOnce(Buffer.alloc(16).toString('base64'));

        expect(keyStore.readIntegrityKey()).toBeNull();
    });

    it('returns null when secure storage cannot be queried', async () => {
        const keyStore = await loadKeyStore();
        keyStore.createIntegrityKey();
        safeStorage.isEncryptionAvailable.mockImplementation(() => {
            throw new Error('keychain unavailable');
        });

        expect(keyStore.readIntegrityKey()).toBeNull();
        expect(keyStore.createIntegrityKey()).toBeNull();
        expect(existsSync(KEY_PATH)).toBe(true);
    });

    it('logs and returns null when the key file cannot be written', async () => {
        const keyStore = await loadKeyStore();
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        mkdirSync(KEY_PATH);

        expect(keyStore.createIntegrityKey()).toBeNull();
        expect(error).toHaveBeenCalledTimes(1);
        expect(error.mock.calls[0][0]).toContain('[integrity]');
    });

    it('returns null when no key file exists', async () => {
        const keyStore = await loadKeyStore();

        expect(keyStore.readIntegrityKey()).toBeNull();
    });
});
