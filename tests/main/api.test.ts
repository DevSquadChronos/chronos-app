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

    it('treats a 201 as success without attempting to parse a body, like 204', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 201 } as unknown as Response);

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'success', data: undefined });
    });

    it('treats a 204 as success without attempting to parse a body', async () => {
        fetchMock.mockResolvedValue({ ok: true, status: 204 } as unknown as Response);

        const result = await api.get('/whatever');

        expect(result).toEqual({ kind: 'success', data: undefined });
    });

    it('still reports an http-error for a non-2xx response', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'nope' }, 422));

        const result = await api.post('/whatever');

        expect(result).toEqual({ kind: 'http-error', status: 422 });
    });

    it('reports a network-error when fetch itself throws', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        const result = await api.get('/whatever');

        expect(result).toEqual({ kind: 'network-error' });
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
