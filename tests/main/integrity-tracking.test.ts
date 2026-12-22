import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-integrity-tracking';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

const reverse = (value: string) => value.split('').reverse().join('');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) },
    safeStorage: {
        isEncryptionAvailable: () => true,
        getSelectedStorageBackend: () => 'unknown',
        encryptString: (value: string) => Buffer.from(reverse(value)),
        decryptString: (value: Buffer) => reverse(value.toString())
    }
}));

const START = {
    organizationSlug: 'atlas-labs',
    taskId: 501,
    taskTitle: 'Offline sync',
    projectName: 'Mobile App'
};

function cleanup() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }

    rmSync(join(DB_DIR, 'integrity-key.dat'), { force: true });
}

async function loadService() {
    vi.resetModules();

    return import('@/main/services/tracking');
}

async function getDb() {
    const { getDb: open } = await import('@/main/services/db');

    return open();
}

async function pausedSession() {
    const service = await loadService();

    service.startTracking(START, 'member-1');
    vi.advanceTimersByTime(60_000);
    service.pauseTracking();

    return service;
}

describe('tracking session integrity', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mkdirSync(DB_DIR, { recursive: true });
        cleanup();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        cleanup();
    });

    it('seals the session row on every write', async () => {
        await pausedSession();
        const db = await getDb();
        const row = db.prepare('SELECT * FROM tracking_sessions').get() as Record<string, unknown>;

        expect(row.integrity).toMatch(/^[0-9a-f]{64}$/);
    });

    it('restores an untouched current session', async () => {
        await pausedSession();

        const restored = (await loadService()).restoreTracking('member-1');

        expect(restored?.taskId).toBe(501);
    });

    it('does not restore a current session whose duration was edited', async () => {
        await pausedSession();
        const db = await getDb();

        db.exec('UPDATE tracking_sessions SET duration_ms = 360000000');

        expect((await loadService()).restoreTracking('member-1')).toBeNull();
    });

    it('does not restore a current session whose periods were edited', async () => {
        await pausedSession();
        const db = await getDb();

        db.exec(
            `UPDATE tracking_sessions SET periods_json =
                '[{"startedAt":"2026-09-04T01:00:00.000Z","endedAt":"2026-09-04T23:00:00.000Z"}]'`
        );

        expect((await loadService()).restoreTracking('member-1')).toBeNull();
    });

    it('discards an edited session from the database and the pending list', async () => {
        await pausedSession();
        const db = await getDb();

        db.exec('UPDATE tracking_sessions SET duration_ms = 360000000');
        const service = await loadService();

        expect(service.listPendingSessions('member-1')).toHaveLength(0);
        expect(db.prepare('SELECT COUNT(*) AS n FROM tracking_sessions').get()?.n).toBe(0);
    });

    it('deletes the edited current session when it is refused at startup', async () => {
        await pausedSession();
        const db = await getDb();

        db.exec('UPDATE tracking_sessions SET duration_ms = 360000000');

        expect((await loadService()).restoreTracking('member-1')).toBeNull();
        expect(db.prepare('SELECT COUNT(*) AS n FROM tracking_sessions').get()?.n).toBe(0);
    });

    it('keeps listing an untouched pending session', async () => {
        await pausedSession();

        expect((await loadService()).listPendingSessions('member-1')).toHaveLength(1);
    });

    it('excludes an edited closed session from the unsynced-today list', async () => {
        const service = await loadService();

        service.startTracking(START, 'member-1');
        vi.advanceTimersByTime(60_000);
        service.switchTracking({ ...START, taskId: 502 }, 'member-1');
        const db = await getDb();

        expect(service.listClosedUnsyncedToday('member-1', 'atlas-labs')).toHaveLength(1);

        db.exec(`UPDATE tracking_sessions SET duration_ms = 360000000 WHERE task_id = 501`);

        expect(service.listClosedUnsyncedToday('member-1', 'atlas-labs')).toHaveLength(0);
    });

    it('stays intact when only the sync bookkeeping changes', async () => {
        const service = await pausedSession();
        const id = service.getTracking()?.clientSessionId as string;

        service.setSyncState(id, 'failed');

        expect((await loadService()).listPendingSessions('member-1')).toHaveLength(1);
    });

    it('re-seals when the session is updated later', async () => {
        const service = await loadService();

        service.startTracking(START, 'member-1');
        vi.advanceTimersByTime(60_000);
        service.pauseTracking();
        const db = await getDb();
        const before = (
            db.prepare('SELECT integrity FROM tracking_sessions').get() as {
                integrity: string;
            }
        ).integrity;

        service.resumeTracking();
        vi.advanceTimersByTime(30_000);
        service.checkpointNow();

        const after = (
            db.prepare('SELECT integrity FROM tracking_sessions').get() as {
                integrity: string;
            }
        ).integrity;

        expect(after).not.toBe(before);
        expect((await loadService()).restoreTracking('member-1')).not.toBeNull();
    });
});
