import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { openProjectPage, readTimeEntries } from '@/main/services/time-entries';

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
                    source: '',
                    project: { id: 12, name: '[sparta] Claude Design' },
                    task: { id: 907, title: 'New hours section' },
                    clientSessionId: null
                },
                {
                    id: 4822,
                    startedAt: '2026-09-22T12:40:00.000Z',
                    endedAt: null,
                    trackedSeconds: 620,
                    source: '',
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
                    { ...ENTRY, project: { id: 'x', name: '' } },
                    ENTRY
                ]
            })
        );

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok).toBe(true);
        expect(result.ok && result.value.map((entry) => entry.id)).toEqual([4821]);
    });

    it('keeps a PTO entry that has no project or task', async () => {
        const pto = { ...ENTRY, id: 217, source: 'pto', project: null, task: null };

        fetchMock.mockResolvedValue(jsonResponse({ entries: [pto] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok && result.value).toEqual([
            expect.objectContaining({ id: 217, source: 'pto', project: null, task: null })
        ]);
    });

    it('defaults a missing source to an empty string', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [ENTRY] }));

        const result = await readTimeEntries('token-123', 'atlas-labs');

        expect(result.ok && result.value[0].source).toBe('');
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

    it('passes a timeout through when one is asked for', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ entries: [] }));

        await readTimeEntries('token-123', 'atlas-labs', { from: 'a', to: 'b' }, 20_000);

        expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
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
