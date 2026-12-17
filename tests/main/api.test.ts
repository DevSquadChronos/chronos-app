import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    api,
    APP_VERSION_HEADER,
    onUpgradeRequired,
    toBackendTimestamp
} from '@/main/services/api';
import { getClockState, isClockVerified, resetClock } from '@/main/services/clock';

const fetchMock = vi.fn();

function emptyBodyResponse(status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => {
            throw new SyntaxError('Unexpected end of JSON input');
        }
    } as unknown as Response;
}

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

describe('api request', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('treats a 2xx with a JSON body as success', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: { ok: true } });
    });

    it('treats a 2xx with an empty/unparseable body as an http-error', async () => {
        fetchMock.mockResolvedValue(emptyBodyResponse(200));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'http-error', status: 200 });
    });

    it('treats a 202 with an empty body as success', async () => {
        fetchMock.mockResolvedValue(emptyBodyResponse(202));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: undefined });
    });

    it('treats a 202 with a JSON body as success and returns the body', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ client_id: 'abc' }, 202));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: { client_id: 'abc' } });
    });

    it('treats a 201 as success without attempting to parse a body, like 204', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 201 } as unknown as Response);

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: undefined });
    });

    it('reads the body of a 201 when it has one (DTT-167)', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ task: { id: 1 } }, 201));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: { task: { id: 1 } } });
    });

    it('treats a 204 as success without attempting to parse a body', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 204 } as unknown as Response);

        const result = await api.get('/whatever');

        expect(result).toEqual({ kind: 'success', data: undefined });
    });

    it('still reports an http-error for a non-2xx response', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'nope' }, 422));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'http-error', status: 422, data: { message: 'nope' } });
    });

    it('keeps no error body when a non-2xx response is not JSON (DTT-167)', async () => {
        fetchMock.mockResolvedValue(emptyBodyResponse(500));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'http-error', status: 500, data: undefined });
    });

    it('reports a network-error when fetch itself throws', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        const result = await api.get('/whatever');

        expect(result).toEqual({ kind: 'network-error' });
    });

    it('never sends an Origin or Referer, so the server keeps bearer requests stateless', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.post('/api/broadcasting/auth', {
            token: 'token-123',
            body: { socket_id: '1.2' }
        });

        const headers = Object.keys(fetchMock.mock.calls[0][1].headers).map((name) =>
            name.toLowerCase()
        );

        expect(headers).not.toContain('origin');
        expect(headers).not.toContain('referer');
        expect(headers).toContain('authorization');
    });

    it('merges extra headers into the request', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.post('/whatever', {
            token: 'token-123',
            body: { a: 1 },
            headers: { 'X-Signature': 'v1=abc' }
        });

        const headers = fetchMock.mock.calls[0][1].headers;

        expect(headers['X-Signature']).toBe('v1=abc');
        expect(headers.Authorization).toBe('Bearer token-123');
        expect(headers['Content-Type']).toBe('application/json');
    });

    it('sends a string body unchanged instead of serializing it again', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.post('/whatever', { body: '{"a":1}' });

        expect(fetchMock.mock.calls[0][1].body).toBe('{"a":1}');
    });

    it('reports a redirect that landed on an HTML page as an http-error, never as success', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 200,
            redirected: true,
            statusText: 'OK',
            json: async () => {
                throw new SyntaxError('Unexpected token < in JSON');
            }
        } as unknown as Response);

        const result = await api.post('/api/broadcasting/auth', { token: 'token-123' });

        expect(result).toEqual({ kind: 'http-error', status: 200 });
    });
});

describe('toBackendTimestamp', () => {
    it('drops milliseconds and spells UTC as an offset', () => {
        expect(toBackendTimestamp('2026-10-05T17:03:12.123Z')).toBe('2026-10-05T17:03:12+00:00');
    });

    it('spells UTC as an offset when there are no milliseconds', () => {
        expect(toBackendTimestamp('2026-10-05T17:03:12Z')).toBe('2026-10-05T17:03:12+00:00');
    });
});

describe('api request feeds the trusted clock', () => {
    const DATE_HEADER = 'Fri, 13 Nov 2026 12:00:00 GMT';
    const DATE_MS = Date.UTC(2026, 10, 13, 12, 0, 0);
    let mono = 0;

    function datedResponse(status: number, date: string | null = DATE_HEADER): Response {
        return {
            ok: status >= 200 && status < 300,
            status,
            statusText: 'Status',
            headers: new Headers(date ? { Date: date } : {}),
            json: async () => ({})
        } as unknown as Response;
    }

    beforeEach(() => {
        resetClock();
        mono = 1_000;
        vi.spyOn(performance, 'now').mockImplementation(() => mono);
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        resetClock();
    });

    it.each([200, 500])('anchors on the Date header of a %s response', async (status) => {
        fetchMock.mockImplementation(async () => {
            mono += 80;

            return datedResponse(status);
        });

        await api.get('/whatever');

        expect(getClockState()).toEqual({
            serverMs: DATE_MS + 40,
            monoAtSync: 1_080,
            rttMs: 80,
            verified: true
        });
    });

    it('stays unverified on a network error', async () => {
        fetchMock.mockRejectedValue(new TypeError('fetch failed'));

        await api.get('/whatever');

        expect(isClockVerified()).toBe(false);
    });

    it('stays unverified when the response has no Date header', async () => {
        fetchMock.mockResolvedValue(datedResponse(200, null));

        await api.get('/whatever');

        expect(isClockVerified()).toBe(false);
    });
});

describe('api request timeouts', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('gives up on a request that never answers when a timeout is asked for', async () => {
        fetchMock.mockImplementation(
            (_url: string, init: RequestInit) =>
                new Promise((_resolve, reject) => {
                    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
                })
        );

        await expect(api.get('/slow', { timeoutMs: 20 })).resolves.toEqual({
            kind: 'network-error'
        });
    });

    it('sends no signal when no timeout is asked for', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.get('/fast');

        expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
    });
});

describe('api app version', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        onUpgradeRequired(null);
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('sends the app version on every request', async () => {
        vi.stubEnv('CHRONOS_APP_VERSION', '1.2.0');
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.get('/api/auth/me', { token: 'token-123' });

        expect(fetchMock.mock.calls[0][1].headers[APP_VERSION_HEADER]).toBe('1.2.0');
    });

    it('sends no version header when the build has no version', async () => {
        vi.stubEnv('CHRONOS_APP_VERSION', '');
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await api.get('/api/auth/me');

        expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty(APP_VERSION_HEADER);
    });

    it('reports a 426 to the upgrade handler and still returns it as an http-error', async () => {
        const handler = vi.fn();
        onUpgradeRequired(handler);
        fetchMock.mockResolvedValue(jsonResponse({ minimum_version: '1.2.0' }, 426));

        const result = await api.post('/api/organizations/atlas/tracking/sessions');

        expect(handler).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            kind: 'http-error',
            status: 426,
            data: { minimum_version: '1.2.0' }
        });
    });

    it('does not call the upgrade handler for other errors', async () => {
        const handler = vi.fn();
        onUpgradeRequired(handler);
        fetchMock.mockResolvedValue(jsonResponse({}, 401));

        await api.get('/api/auth/me');

        expect(handler).not.toHaveBeenCalled();
    });
});
