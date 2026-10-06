import { createHash, createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSigningKey = vi.fn();
const refreshSigningKey = vi.fn();

vi.mock('@/main/services/signing/key', () => ({
    getSigningKey: (...args: unknown[]) => getSigningKey(...args),
    refreshSigningKey: (...args: unknown[]) => refreshSigningKey(...args)
}));

const { signedApi } = await import('@/main/services/signing/signed-api');

const fetchMock = vi.fn();
const KEY = { keyId: 'key-1', key: Buffer.from('test-secret-key').toString('base64') };
const PATH = '/api/organizations/acme/tracking/sessions';

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

function sha256(data: string | Uint8Array): string {
    return createHash('sha256').update(data).digest('hex');
}

function expectedSignature(method: string, path: string, digest: string, key = KEY): string {
    const hmac = createHmac('sha256', Buffer.from(key.key, 'base64'))
        .update(`v1\n${method}\n${path}\n${digest}`)
        .digest('hex');

    return `v1=${hmac}`;
}

describe('signed api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        getSigningKey.mockReset();
        refreshSigningKey.mockReset();
        getSigningKey.mockResolvedValue({ kind: 'success', data: KEY });
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('signs a JSON post over the exact body that is sent', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

        await signedApi.post(PATH, { token: 'token-123', body: { client_session_id: 's1' } });

        const [url, init] = fetchMock.mock.calls[0];

        expect(url).toContain(PATH);
        expect(init.method).toBe('POST');
        expect(init.headers.Authorization).toBe('Bearer token-123');
        expect(init.headers['X-Signature-Key-Id']).toBe('key-1');
        expect(init.headers['X-Signature']).toBe(
            expectedSignature('POST', PATH, sha256(init.body as string))
        );
        expect(init.body).toBe('{"client_session_id":"s1"}');
    });

    it('signs a patch with the patch method', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}));

        await signedApi.patch(`${PATH}/s1/time`, { token: 'token-123', body: { elapsed_ms: 5 } });

        const init = fetchMock.mock.calls[0][1];

        expect(init.method).toBe('PATCH');
        expect(init.headers['X-Signature']).toBe(
            expectedSignature('PATCH', `${PATH}/s1/time`, sha256(init.body as string))
        );
    });

    it('requests the key with the same token', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}));

        await signedApi.post(PATH, { token: 'token-123', body: {} });

        expect(getSigningKey).toHaveBeenCalledWith('token-123');
    });

    it('signs multipart uploads over their fields and image content', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}));
        const fields = {
            captured_at: '2026-10-06T10:00:00+00:00',
            client_id: 'abc123',
            display_index: '0'
        };
        const image = new Uint8Array([1, 2, 3]);
        const form = new FormData();

        for (const [name, value] of Object.entries(fields)) form.append(name, value);

        await signedApi.post(`${PATH}/s1/screenshots`, {
            token: 'token-123',
            body: form,
            multipart: { fields, imageBytes: image }
        });

        const init = fetchMock.mock.calls[0][1];
        const canonical = [
            'captured_at=2026-10-06T10:00:00+00:00',
            'client_id=abc123',
            'display_index=0',
            `image_sha256=${sha256(image)}`
        ].join('\n');

        expect(init.body).toBe(form);
        expect(init.headers['X-Signature']).toBe(
            expectedSignature('POST', `${PATH}/s1/screenshots`, sha256(canonical))
        );
    });

    it('never sends a request when the key fetch hits the network error', async () => {
        getSigningKey.mockResolvedValue({ kind: 'network-error' });

        const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

        expect(result).toEqual({ kind: 'network-error' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('returns the key fetch http status without sending the request', async () => {
        getSigningKey.mockResolvedValue({ kind: 'http-error', status: 401 });

        const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

        expect(result).toEqual({ kind: 'http-error', status: 401 });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('passes the backend response through untouched', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ session: { id: 1 } }));

        const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

        expect(result).toEqual({ kind: 'success', data: { session: { id: 1 } } });
    });

    it('does not refresh the key on a 400 signature rejection', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ code: 'signature_invalid' }, 400));

        const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

        expect(result).toEqual({ kind: 'http-error', status: 400 });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(getSigningKey).toHaveBeenCalledTimes(1);
        expect(refreshSigningKey).not.toHaveBeenCalled();
    });

    describe('key rotation', () => {
        const ROTATED = { keyId: 'key-2', key: Buffer.from('rotated-secret').toString('base64') };

        it('refreshes the key once on a 409 and resends re-signed with the new key', async () => {
            fetchMock
                .mockResolvedValueOnce(jsonResponse({ code: 'signature_key_outdated' }, 409))
                .mockResolvedValueOnce(jsonResponse({ ok: true }));
            refreshSigningKey.mockResolvedValue({ kind: 'success', data: ROTATED });

            const result = await signedApi.post(PATH, { token: 'token-123', body: { a: 1 } });

            expect(result).toEqual({ kind: 'success', data: { ok: true } });
            expect(refreshSigningKey).toHaveBeenCalledTimes(1);
            expect(refreshSigningKey).toHaveBeenCalledWith('token-123');
            expect(fetchMock).toHaveBeenCalledTimes(2);

            const [first, second] = fetchMock.mock.calls.map(([, init]) => init);

            expect(first.headers['X-Signature-Key-Id']).toBe('key-1');
            expect(second.headers['X-Signature-Key-Id']).toBe('key-2');
            expect(second.body).toBe(first.body);
            expect(second.headers['X-Signature']).toBe(
                expectedSignature('POST', PATH, sha256(second.body as string), ROTATED)
            );
        });

        it('stops after one refresh when the resend is rejected again', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ code: 'signature_key_outdated' }, 409));
            refreshSigningKey.mockResolvedValue({ kind: 'success', data: ROTATED });

            const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

            expect(result).toEqual({ kind: 'http-error', status: 409 });
            expect(refreshSigningKey).toHaveBeenCalledTimes(1);
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        it('returns the refresh failure and sends nothing more', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 409));
            refreshSigningKey.mockResolvedValue({ kind: 'network-error' });

            const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

            expect(result).toEqual({ kind: 'network-error' });
            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it('returns the refresh http status when the refresh is refused', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 409));
            refreshSigningKey.mockResolvedValue({ kind: 'http-error', status: 401 });

            const result = await signedApi.post(PATH, { token: 'token-123', body: {} });

            expect(result).toEqual({ kind: 'http-error', status: 401 });
        });

        it('resends a multipart upload re-signed with the new key', async () => {
            fetchMock
                .mockResolvedValueOnce(jsonResponse({}, 409))
                .mockResolvedValueOnce(jsonResponse({}));
            refreshSigningKey.mockResolvedValue({ kind: 'success', data: ROTATED });
            const fields = { captured_at: 'x', client_id: 'c', display_index: '0' };
            const form = new FormData();

            await signedApi.post(`${PATH}/s1/screenshots`, {
                token: 'token-123',
                body: form,
                multipart: { fields, imageBytes: new Uint8Array([9]) }
            });

            const second = fetchMock.mock.calls[1][1];

            expect(second.body).toBe(form);
            expect(second.headers['X-Signature-Key-Id']).toBe('key-2');
        });
    });
});
