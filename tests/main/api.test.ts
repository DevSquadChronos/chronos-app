import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, toBackendTimestamp } from '@/main/services/api';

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

    describe('timeouts', () => {
        function abortable(): (url: string, init: RequestInit) => Promise<Response> {
            return (_url, init) =>
                new Promise((_resolve, reject) => {
                    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
                });
        }

        it('reports a request that never answers as timed out', async () => {
            fetchMock.mockImplementation(abortable());

            await expect(api.get('/slow', { timeoutMs: 20 })).resolves.toEqual({
                kind: 'network-error',
                timedOut: true
            });
        });

        it('reports a timeout while reading the answer as timed out, not as success or an error', async () => {
            fetchMock.mockImplementation((_url: string, init: RequestInit) =>
                Promise.resolve({
                    ok: true,
                    status: 201,
                    statusText: 'Created',
                    json: () =>
                        new Promise((_resolve, reject) => {
                            init.signal?.addEventListener('abort', () =>
                                reject(init.signal?.reason)
                            );
                        })
                } as unknown as Response)
            );

            await expect(api.post('/entries', { timeoutMs: 20, body: {} })).resolves.toEqual({
                kind: 'network-error',
                timedOut: true
            });
        });

        it('sends no signal when no timeout is asked for', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

            await api.get('/fast');

            expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
        });
    });
});

describe('api request, answer cut off', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('treats a CLI answer cut off mid-body as a dropped line, not as success or an error', async () => {
        for (const status of [200, 201]) {
            fetchMock.mockResolvedValueOnce({
                ok: true,
                status,
                statusText: 'OK',
                json: async () => {
                    throw new TypeError('terminated');
                }
            } as unknown as Response);

            await expect(api.post('/entries', { body: {}, timeoutMs: 1000 })).resolves.toEqual({
                kind: 'network-error'
            });
        }
    });

    it('keeps the app sync rule: a queued 202 cut off mid-body is still accepted, so it is never resent', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 202,
            statusText: 'Accepted',
            json: async () => {
                throw new TypeError('terminated');
            }
        } as unknown as Response);

        await expect(api.patch('/tracking/sessions/x/time', { body: {} })).resolves.toEqual({
            kind: 'success',
            data: undefined
        });
        await expect(
            api.patch('/tracking/sessions/x/time', { body: {}, timeoutMs: 1000 })
        ).resolves.toEqual({ kind: 'success', data: undefined });
    });

    it('keeps the app behaviour for a cut-off 200 or 201 when no timeout is asked for', async () => {
        for (const [status, expected] of [
            [200, { kind: 'http-error', status: 200 }],
            [201, { kind: 'success', data: undefined }]
        ] as const) {
            fetchMock.mockResolvedValueOnce({
                ok: true,
                status,
                statusText: 'OK',
                json: async () => {
                    throw new TypeError('terminated');
                }
            } as unknown as Response);

            await expect(api.post('/tasks', { body: {} })).resolves.toEqual(expected);
        }
    });
});
