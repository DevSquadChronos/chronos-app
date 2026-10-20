import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTaskPinned } from '@/main/services/task-pins';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

describe('task pins service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('pins with a PUT on the task pin path, with the bearer token and no body', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ task_id: 42, pinned_today: true }));

        await setTaskPinned('token-123', 'atlas-labs', 42, true);

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/organizations\/atlas-labs\/tasks\/42\/pin$/);
        expect(init.method).toBe('PUT');
        expect(init.headers.Authorization).toBe('Bearer token-123');
        expect(init.body).toBeUndefined();
    });

    it('unpins with a DELETE on the task pin path', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ task_id: 42, pinned_today: false }));

        await setTaskPinned('token-123', 'atlas-labs', 42, false);

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/organizations\/atlas-labs\/tasks\/42\/pin$/);
        expect(init.method).toBe('DELETE');
    });

    it('maps the confirmed pin state', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ task_id: 42, pinned_today: true }));

        await expect(setTaskPinned('token-123', 'atlas-labs', 42, true)).resolves.toEqual({
            ok: true,
            value: { taskId: 42, pinnedToday: true }
        });
    });

    it.each([
        ['an empty object', {}],
        ['a missing pin state', { task_id: 42 }],
        ['a string pin state', { task_id: 42, pinned_today: 'true' }],
        ['a non-numeric task id', { task_id: 'x', pinned_today: true }],
        ['null', null]
    ])('returns unknown_error for %s', async (_label, body) => {
        fetchMock.mockResolvedValue(jsonResponse(body));

        await expect(setTaskPinned('token-123', 'atlas-labs', 42, true)).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it.each([
        [401, 'session_expired'],
        [403, 'forbidden'],
        [404, 'not_found'],
        [429, 'unknown_error'],
        [500, 'unknown_error']
    ])('maps HTTP %s to %s', async (status, code) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        await expect(setTaskPinned('token-123', 'atlas-labs', 42, true)).resolves.toEqual({
            ok: false,
            error: { code }
        });
    });

    it('returns network_error when the request throws', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        await expect(setTaskPinned('token-123', 'atlas-labs', 42, false)).resolves.toEqual({
            ok: false,
            error: { code: 'network_error' }
        });
    });
});
