import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createTimeEntry,
    openProjectPage,
    readTimeEntries,
    updateTimeEntry
} from '@/main/services/time-entries';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';

const fetchMock = vi.fn();
const openExternal = vi.fn();

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

const ENTRY = {
    id: 4821,
    started_at: '2026-09-22T10:54:00.000Z',
    ended_at: '2026-09-22T10:58:00.000Z',
    tracked_seconds: 180,
    project: { id: 12, name: '[sparta] Claude Design' },
    task: { id: 907, title: 'New hours section' }
};

const OPEN_ENTRY = {
    id: 4822,
    started_at: '2026-09-22T12:40:00.000Z',
    ended_at: null,
    tracked_seconds: 620,
    project: { id: 12, name: '[sparta] Claude Design' },
    task: null
};

describe('time entries service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('maps the backend payload onto the contract', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [ENTRY, OPEN_ENTRY] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: true,
            value: [
                {
                    id: 4821,
                    startedAt: '2026-09-22T10:54:00.000Z',
                    endedAt: '2026-09-22T10:58:00.000Z',
                    trackedSeconds: 180,
                    project: { id: 12, name: '[sparta] Claude Design' },
                    task: { id: 907, title: 'New hours section' },
                    clientSessionId: null
                },
                {
                    id: 4822,
                    startedAt: '2026-09-22T12:40:00.000Z',
                    endedAt: null,
                    trackedSeconds: 620,
                    project: { id: 12, name: '[sparta] Claude Design' },
                    task: null,
                    clientSessionId: null
                }
            ]
        });
    });

    it('asks over the organization path for the local day', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [] }));

        await readTimeEntries('token-123', 'atlas-labs');

        const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost');

        expect(url.pathname).toContain('/api/organizations/atlas-labs/time-entries');

        const from = new Date(url.searchParams.get('from') as string);
        const to = new Date(url.searchParams.get('to') as string);

        expect(from.getHours()).toBe(0);
        expect(from.getMinutes()).toBe(0);
        expect(to.getTime() - from.getTime()).toBe(86_400_000);
    });

    it('asks for an explicit window when one is given', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [] }));

        await readTimeEntries('token-123', 'atlas-labs', {
            from: '2026-10-01T03:00:00.000Z',
            to: '2026-10-09T03:00:00.000Z'
        });

        const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost');

        expect(url.searchParams.get('from')).toBe('2026-10-01T03:00:00.000Z');
        expect(url.searchParams.get('to')).toBe('2026-10-09T03:00:00.000Z');
    });

    it('sends the bearer token', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [] }));

        await readTimeEntries('token-123', 'atlas-labs');

        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
    });

    it('returns an empty list for a day with nothing tracked', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [] }));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({ ok: true, value: [] });
    });

    it('drops a malformed row rather than failing the whole read', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({
                entries: [
                    { ...ENTRY, id: 'nope' },
                    { ...ENTRY, started_at: 'not-a-date' },
                    { ...ENTRY, project: null },
                    ENTRY
                ]
            })
        );

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok).toBe(true);
        expect(result.ok && result.value.map((entry) => entry.id)).toEqual([4821]);
    });

    it('nulls a malformed task rather than dropping the row', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [{ ...ENTRY, task: 'UI Audit' }] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok && result.value[0].task).toBeNull();
    });

    it('zeroes a malformed tracked seconds value rather than dropping the row', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [{ ...ENTRY, tracked_seconds: -5 }] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok && result.value[0].trackedSeconds).toBe(0);
    });

    it('treats a malformed end as an open entry', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [{ ...ENTRY, ended_at: 'later' }] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok && result.value[0].endedAt).toBeNull();
    });

    it('returns an empty list when the envelope is malformed', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ nope: true }));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({ ok: true, value: [] });
    });

    it('reports an expired session on 401', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 401));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
    });

    it.each([403, 404])('reports the organization as forbidden on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.FORBIDDEN }
        });
    });

    it.each([422, 500])('reports an unknown error on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
    });

    it('reports a network error when the request never completes', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        expect(await readTimeEntries('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
    });
});

describe('openProjectPage', () => {
    beforeEach(() => {
        openExternal.mockReset();
    });

    it('composes the project url from the api base url', async () => {
        await openProjectPage('atlas-labs', 12);

        expect(openExternal).toHaveBeenCalledWith('http://localhost:8000/atlas-labs/projects/12');
    });

    it('escapes the slug rather than letting it shape the url', async () => {
        await openProjectPage('atlas labs', 12);

        expect(openExternal).toHaveBeenCalledWith('http://localhost:8000/atlas%20labs/projects/12');
    });

    it('always opens the configured host', async () => {
        await openProjectPage('atlas-labs', 99);

        const url = new URL(openExternal.mock.calls[0][0] as string);

        expect(url.protocol).toBe('http:');
        expect(url.host).toBe('localhost:8000');
    });
});

describe('time entries service, manual entries', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const WRITE = {
        date: '2026-09-22',
        startedAt: '2026-09-22T10:54:00.000Z',
        endedAt: '2026-09-22T10:58:00.000Z',
        projectId: 12,
        taskId: 907,
        reason: 'Forgot the timer',
        overwrite: false
    };

    it('posts a new entry and maps the answer', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entry: ENTRY }, 201));

        const result = await createTimeEntry('token-123', 'atlas-labs', WRITE);
        const [url, init] = fetchMock.mock.calls[0];

        expect(url).toContain('/api/organizations/atlas-labs/time-entries');
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body)).toEqual({
            date: '2026-09-22',
            started_at: '2026-09-22T10:54:00.000Z',
            ended_at: '2026-09-22T10:58:00.000Z',
            project_id: 12,
            task_id: 907,
            reason: 'Forgot the timer',
            overwrite: false
        });
        expect(result).toMatchObject({ ok: true, value: { id: 4821, trackedSeconds: 180 } });
    });

    it('replaces an existing entry with PUT', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entry: ENTRY }));

        await updateTimeEntry('token-123', 'atlas-labs', 4821, WRITE);
        const [url, init] = fetchMock.mock.calls[0];

        expect(url).toContain('/api/organizations/atlas-labs/time-entries/4821');
        expect(init.method).toBe('PUT');
    });

    it('returns the first message of each invalid field', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(
                { errors: { started_at: ['Overlaps 9:00 AM – 10:00 AM (Chronos)', 'other'] } },
                422
            )
        );

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE)).resolves.toEqual({
            ok: false,
            error: {
                code: 'validation_failed',
                fields: { started_at: 'Overlaps 9:00 AM – 10:00 AM (Chronos)' }
            }
        });
    });

    it('treats a 404 on edit as not found', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'No query results for model.' }, 404));

        await expect(updateTimeEntry('token-123', 'atlas-labs', 1, WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'not_found' }
        });
    });

    it('maps a network failure', async () => {
        fetchMock.mockRejectedValue(new TypeError('offline'));

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE)).resolves.toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
    });

    it('keeps the entry version and sends it back on edit', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({ entries: [{ ...ENTRY, version: '2026-09-22T10:58:01.000Z' }] })
        );
        fetchMock.mockResolvedValueOnce(jsonResponse({ entry: ENTRY }));

        const read = await readTimeEntries('token-123', 'atlas-labs');

        expect(read).toMatchObject({ ok: true, value: [{ version: '2026-09-22T10:58:01.000Z' }] });

        await updateTimeEntry('token-123', 'atlas-labs', 4821, {
            ...WRITE,
            version: '2026-09-22T10:58:01.000Z'
        });

        expect(JSON.parse(fetchMock.mock.calls[1][1].body).version).toBe(
            '2026-09-22T10:58:01.000Z'
        );
    });

    it('tells a timeout apart from being offline', async () => {
        fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE, 20_000)).resolves.toEqual({
            ok: false,
            error: { code: 'timed_out' }
        });
    });

    it('recognises a server without the manual entry endpoints', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({ message: 'The route could not be found.' }, 404)
        );
        fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Method not allowed.' }, 405));

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'unsupported' }
        });
        await expect(updateTimeEntry('token-123', 'atlas-labs', 1, WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'unsupported' }
        });
    });

    it('tells a removed organization apart from a missing endpoint', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: '' }, 404));

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'organization_missing' }
        });
    });

    it('says "could not confirm" when the server answered 2xx with an unreadable entry', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ unexpected: true }, 201));

        await expect(createTimeEntry('token-123', 'atlas-labs', WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'timed_out' }
        });
    });

    it('says "could not confirm" when an edit answered 200 with an unreadable body', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 200,
            statusText: 'OK',
            json: async () => {
                throw new SyntaxError('Unexpected token <');
            }
        } as unknown as Response);

        await expect(updateTimeEntry('token-123', 'atlas-labs', 4821, WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'timed_out' }
        });
    });

    it('reads an empty 404 on edit as a missing entry, not a missing organization', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: '' }, 404));

        await expect(updateTimeEntry('token-123', 'atlas-labs', 4821, WRITE)).resolves.toEqual({
            ok: false,
            error: { code: 'not_found' }
        });
    });
});
