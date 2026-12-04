import { createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA_DIR = '/tmp/dtt-app-test-signing-e2e';
const DB_PATH = join(USER_DATA_DIR, 'chronos.sqlite3');
const TOKEN = 'token-123';
const SESSION_ID = 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566';

const reverse = (value: string) => value.split('').reverse().join('');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA_DIR) },
    safeStorage: {
        isEncryptionAvailable: () => true,
        getSelectedStorageBackend: () => 'unknown',
        encryptString: (value: string) => Buffer.from(reverse(value)),
        decryptString: (value: Buffer) => reverse(value.toString())
    }
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: () => null,
    elapsedOfOpenPeriodMs: () => 0,
    isSessionSynced: () => true
}));

vi.mock('@/main/services/storage', () => ({
    readSession: () => ({ token: 'token-123', userId: 'member-1' })
}));

vi.mock('@/main/services/sync/account', () => ({ pauseAllSync: vi.fn() }));
vi.mock('@/main/services/idle', () => ({ setIdleThresholdMinutes: vi.fn() }));
vi.mock('@/main/ipc/tracking-events', () => ({ emitScreenshotCaptureWarning: vi.fn() }));
vi.mock('@/main/services/screenshot/capture', () => ({ captureAllDisplays: vi.fn() }));

interface BackendKey {
    keyId: string;
    key: string;
}

const backend = {
    key: { keyId: 'key-1', key: '' } as BackendKey,
    tamperInTransit: false,
    alwaysKeyOutdated: false,
    keyFetches: 0,
    accepted: [] as string[],
    rejections: [] as { code: string; path: string }[]
};

function newKey(keyId: string): BackendKey {
    return { keyId, key: randomBytes(32).toString('base64') };
}

function sha256(data: string | Uint8Array): string {
    return createHash('sha256').update(data).digest('hex');
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];

    for await (const chunk of req) {
        chunks.push(chunk as Buffer);
    }

    return Buffer.concat(chunks);
}

async function bodyDigest(req: IncomingMessage, raw: Buffer): Promise<string> {
    const contentType = String(req.headers['content-type'] ?? '');

    if (!contentType.startsWith('multipart/form-data')) {
        const body = backend.tamperInTransit ? Buffer.concat([raw, Buffer.from(' ')]) : raw;

        return sha256(body);
    }

    const form = await new Request('http://localhost/', {
        method: 'POST',
        headers: { 'content-type': contentType },
        body: raw
    }).formData();
    const fields: string[] = [];
    const files: string[] = [];

    for (const [name, value] of form.entries()) {
        if (typeof value === 'string') {
            fields.push(`${name}=${value}`);
            continue;
        }

        const bytes = new Uint8Array(await value.arrayBuffer());

        if (backend.tamperInTransit) {
            bytes[0] ^= 1;
        }

        files.push(`${name}_sha256=${sha256(bytes)}`);
    }

    return sha256([...fields.sort(), ...files.sort()].join('\n'));
}

function reject(
    res: import('node:http').ServerResponse,
    status: number,
    code: string,
    path: string
) {
    backend.rejections.push({ code, path });
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code }));
}

async function handle(req: IncomingMessage, res: import('node:http').ServerResponse) {
    const path = req.url ?? '';

    if (req.method === 'GET' && path === '/api/auth/signing-key') {
        backend.keyFetches += 1;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ key_id: backend.key.keyId, key: backend.key.key }));

        return;
    }

    const raw = await readBody(req);
    const signature = req.headers['x-signature'];

    if (typeof signature !== 'string') {
        return reject(res, 400, 'signature_missing', path);
    }

    if (backend.alwaysKeyOutdated || req.headers['x-signature-key-id'] !== backend.key.keyId) {
        return reject(res, 409, 'signature_key_outdated', path);
    }

    const digest = await bodyDigest(req, raw);
    const expected = `v1=${createHmac('sha256', Buffer.from(backend.key.key, 'base64'))
        .update(`v1\n${req.method}\n${path}\n${digest}`)
        .digest('hex')}`;

    if (signature !== expected) {
        return reject(res, 400, 'signature_invalid', path);
    }

    backend.accepted.push(`${req.method} ${path}`);

    if (path.endsWith('/screenshots')) {
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ client_id: 'queue-entry', monitoringSettings: {} }));

        return;
    }

    if (path.endsWith('/activity') || path.endsWith('/time')) {
        res.writeHead(202).end();

        return;
    }

    res.writeHead(202, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ session: {} }));
}

let server: Server;

beforeAll(async () => {
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    process.env.CHRONOS_ADMIN_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    delete process.env.CHRONOS_ADMIN_API_URL;
    await new Promise<void>((resolve) => server.close(() => resolve()));
});

function cleanup() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }

    rmSync(join(USER_DATA_DIR, 'integrity-key.dat'), { force: true });
    rmSync(join(USER_DATA_DIR, 'signing-key.dat'), { force: true });
    rmSync(join(USER_DATA_DIR, 'screenshots'), { recursive: true, force: true });
}

async function load() {
    vi.resetModules();
    const { getDb } = await import('@/main/services/db');
    const integrity = await import('@/main/services/integrity');
    const timeReport = await import('@/main/services/time-report');
    const screenshot = await import('@/main/services/screenshot');
    const tracking = await import('@/main/services/tracking/api');

    return { db: getDb(), integrity, timeReport, screenshot, tracking };
}

type Loaded = Awaited<ReturnType<typeof load>>;

function insertTimeReport(loaded: Loaded, id: string) {
    const row = {
        id,
        client_session_id: SESSION_ID,
        organization_slug: 'atlas-labs',
        task_id: 501,
        user_id: 'member-1',
        captured_at: '2026-09-04T13:00:00.000Z',
        elapsed_ms: 60_000
    };

    loaded.db
        .prepare(
            `INSERT INTO tracked_time_reports (
                id, client_session_id, organization_slug, task_id, user_id,
                captured_at, elapsed_ms, upload_attempts, integrity
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
            row.id,
            row.client_session_id,
            row.organization_slug,
            row.task_id,
            row.user_id,
            row.captured_at,
            row.elapsed_ms,
            loaded.integrity.sealRow('tracked_time_reports', row)
        );
}

function insertScreenshot(loaded: Loaded, id: string) {
    const filePath = join(USER_DATA_DIR, 'screenshots', `${id}.png`);
    const row = {
        id,
        client_session_id: SESSION_ID,
        organization_slug: 'atlas-labs',
        task_id: 501,
        user_id: 'member-1',
        captured_at: '2026-09-04T13:00:00.000Z',
        display_index: 0,
        file_path: filePath
    };

    writeFileSync(filePath, Buffer.from([1, 2, 3]));
    loaded.db
        .prepare(
            `INSERT INTO screenshots (
                id, client_session_id, organization_slug, task_id, user_id,
                captured_at, display_index, file_path, upload_attempts, integrity
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
            row.id,
            row.client_session_id,
            row.organization_slug,
            row.task_id,
            row.user_id,
            row.captured_at,
            row.display_index,
            row.file_path,
            loaded.integrity.sealRow('screenshots', row)
        );
}

function count(loaded: Loaded, table: string): number {
    return (loaded.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

describe('signing against a contract-faithful backend', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        cleanup();
        mkdirSync(join(USER_DATA_DIR, 'screenshots'), { recursive: true });
        backend.key = newKey('key-1');
        backend.tamperInTransit = false;
        backend.alwaysKeyOutdated = false;
        backend.keyFetches = 0;
        backend.accepted = [];
        backend.rejections = [];
    });

    afterEach(() => {
        vi.restoreAllMocks();
        cleanup();
    });

    describe('valid payloads', () => {
        it('accepts a signed time report and removes it from the queue', async () => {
            const loaded = await load();
            insertTimeReport(loaded, 'r1');

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.accepted).toEqual([
                `PATCH /api/organizations/atlas-labs/tracking/sessions/${SESSION_ID}/time`
            ]);
            expect(backend.rejections).toEqual([]);
            expect(count(loaded, 'tracked_time_reports')).toBe(0);
        });

        it('accepts a signed screenshot upload, including its image digest', async () => {
            const loaded = await load();
            insertScreenshot(loaded, 'shot-1');

            await loaded.screenshot.retryQueuedUploads();

            expect(backend.accepted).toEqual([
                `POST /api/organizations/atlas-labs/tracking/sessions/${SESSION_ID}/screenshots`
            ]);
            expect(count(loaded, 'screenshots')).toBe(0);
        });

        it('fetches the key once and reuses it', async () => {
            const loaded = await load();
            insertTimeReport(loaded, 'r1');
            insertTimeReport(loaded, 'r2');

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.keyFetches).toBe(1);
            expect(backend.accepted).toHaveLength(2);
        });
    });

    describe('payload altered in transit', () => {
        it('rejects a tampered time report with 400, keeps it and retries on the next cycle', async () => {
            backend.tamperInTransit = true;
            const loaded = await load();
            insertTimeReport(loaded, 'r1');

            await loaded.timeReport.retryQueuedUploads();
            await loaded.timeReport.retryQueuedUploads();

            expect(backend.rejections.map((entry) => entry.code)).toEqual([
                'signature_invalid',
                'signature_invalid'
            ]);
            expect(backend.accepted).toEqual([]);
            expect(count(loaded, 'tracked_time_reports')).toBe(1);
        });

        it('delivers the same time report once the interference stops', async () => {
            backend.tamperInTransit = true;
            const loaded = await load();
            insertTimeReport(loaded, 'r1');

            await loaded.timeReport.retryQueuedUploads();
            backend.tamperInTransit = false;
            await loaded.timeReport.retryQueuedUploads();

            expect(backend.accepted).toHaveLength(1);
            expect(count(loaded, 'tracked_time_reports')).toBe(0);
        });

        it('never drops a time report that keeps getting 400, even past the attempt cap', async () => {
            backend.tamperInTransit = true;
            const loaded = await load();
            insertTimeReport(loaded, 'r1');

            for (let attempt = 0; attempt < 12; attempt += 1) {
                await loaded.timeReport.retryQueuedUploads();
            }

            expect(count(loaded, 'tracked_time_reports')).toBe(1);
        });

        it('rejects a tampered screenshot with 400 and keeps the row and its file', async () => {
            backend.tamperInTransit = true;
            const loaded = await load();
            insertScreenshot(loaded, 'shot-1');

            await loaded.screenshot.retryQueuedUploads();

            expect(backend.rejections.map((entry) => entry.code)).toEqual(['signature_invalid']);
            expect(count(loaded, 'screenshots')).toBe(1);
        });

        it('keeps a session whose upsert gets 400 as retryable', async () => {
            backend.tamperInTransit = true;
            const loaded = await load();

            const result = await loaded.tracking.upsertTrackingSession(TOKEN, {
                clientSessionId: SESSION_ID,
                userId: 'member-1',
                organizationSlug: 'atlas-labs',
                taskId: 501,
                taskTitle: 'Offline sync',
                projectName: 'Mobile App',
                status: 'paused',
                startedAt: '2026-09-04T13:00:00.000Z',
                durationMs: 60_000,
                runningSince: null,
                runningSinceMono: null,
                periods: [
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:01:00.000Z' }
                ],
                syncState: 'pending'
            });

            expect(result).toEqual({ ok: false, error: { code: 'unknown_error' } });
            expect(backend.rejections[0].code).toBe('signature_invalid');
        });
    });

    describe('request without a signature', () => {
        it('is rejected with signature_missing', async () => {
            const response = await fetch(
                `${process.env.CHRONOS_ADMIN_API_URL}/api/organizations/atlas-labs/tracking/sessions/${SESSION_ID}/time`,
                {
                    method: 'PATCH',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${TOKEN}`
                    },
                    body: JSON.stringify({ elapsed_ms: 36_000_000 })
                }
            );

            expect(response.status).toBe(400);
            expect(backend.rejections[0].code).toBe('signature_missing');
        });

        it('is rejected when signed with a key the backend never issued', async () => {
            const forged = createHmac('sha256', randomBytes(32)).update('x').digest('hex');
            const response = await fetch(
                `${process.env.CHRONOS_ADMIN_API_URL}/api/organizations/atlas-labs/tracking/sessions/${SESSION_ID}/time`,
                {
                    method: 'PATCH',
                    headers: {
                        'content-type': 'application/json',
                        'x-signature': `v1=${forged}`,
                        'x-signature-key-id': 'key-1'
                    },
                    body: JSON.stringify({ elapsed_ms: 36_000_000 })
                }
            );

            expect(response.status).toBe(400);
            expect(backend.rejections[0].code).toBe('signature_invalid');
        });
    });

    describe('key rotation', () => {
        it('refreshes once on a 409 and the same data is accepted without loss', async () => {
            const loaded = await load();
            insertTimeReport(loaded, 'r1');
            await loaded.timeReport.retryQueuedUploads();
            insertTimeReport(loaded, 'r2');

            backend.key = newKey('key-2');
            backend.keyFetches = 0;
            backend.accepted = [];
            backend.rejections = [];

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.rejections.map((entry) => entry.code)).toEqual([
                'signature_key_outdated'
            ]);
            expect(backend.keyFetches).toBe(1);
            expect(backend.accepted).toHaveLength(1);
            expect(count(loaded, 'tracked_time_reports')).toBe(0);
        });

        it('keeps the data queued when the refreshed key is still refused', async () => {
            backend.alwaysKeyOutdated = true;
            const loaded = await load();
            insertTimeReport(loaded, 'r1');

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.rejections).toHaveLength(2);
            expect(backend.keyFetches).toBe(2);
            expect(count(loaded, 'tracked_time_reports')).toBe(1);
            expect(
                (
                    loaded.db.prepare('SELECT upload_attempts FROM tracked_time_reports').get() as {
                        upload_attempts: number;
                    }
                ).upload_attempts
            ).toBe(1);
        });
    });

    describe('row edited directly in SQLite', () => {
        it('never reaches the backend and the row is deleted', async () => {
            const loaded = await load();
            insertTimeReport(loaded, 'r1');
            loaded.db.exec('UPDATE tracked_time_reports SET elapsed_ms = 36000000');

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.keyFetches).toBe(0);
            expect(backend.accepted).toEqual([]);
            expect(backend.rejections).toEqual([]);
            expect(count(loaded, 'tracked_time_reports')).toBe(0);
        });

        it('deletes only the edited row and still uploads the untouched one', async () => {
            const loaded = await load();
            insertTimeReport(loaded, 'good');
            insertTimeReport(loaded, 'edited');
            loaded.db.exec(`UPDATE tracked_time_reports SET elapsed_ms = 1 WHERE id = 'edited'`);

            await loaded.timeReport.retryQueuedUploads();

            expect(backend.accepted).toHaveLength(1);
            expect(count(loaded, 'tracked_time_reports')).toBe(0);
        });
    });
});
