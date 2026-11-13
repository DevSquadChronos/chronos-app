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

    describe('multipart uploads', () => {
        const VECTOR_KEY = {
            keyId: 'key-1',
            key: 'c2VjcmV0LWtleS1mb3ItdGVzdHMtb25seS0zMmJ5dGVzIQ=='
        };

        function screenshotForm(extra: Record<string, string> = {}): FormData {
            const form = new FormData();

            form.append('image', new Blob([new Uint8Array([1, 2, 3])]), 'shot.png');
            form.append('captured_at', '2026-10-06T10:00:00+00:00');
            form.append('client_id', 'abc123');
            form.append('display_index', '0');

            for (const [name, value] of Object.entries(extra)) {
                form.append(name, value);
            }

            return form;
        }

        async function signatureOf(form: FormData): Promise<string> {
            fetchMock.mockResolvedValue(jsonResponse({}));
            getSigningKey.mockResolvedValue({ kind: 'success', data: VECTOR_KEY });

            await signedApi.post(`${PATH}/s1/screenshots`, { token: 'token-123', body: form });

            return fetchMock.mock.calls.at(-1)?.[1].headers['X-Signature'];
        }

        it('signs the form fields and the image content, matching the pinned vector', async () => {
            const form = screenshotForm();

            const signature = await signatureOf(form);

            expect(fetchMock.mock.calls[0][1].body).toBe(form);
            expect(signature).toBe(
                expectedSignature(
                    'POST',
                    `${PATH}/s1/screenshots`,
                    'fdd9392b0d24c694eb461e0001234805a6471539b7d31e63598ce5938267921b',
                    VECTOR_KEY
                )
            );
        });

        it('signs an extra activity_percent field that is present in the form', async () => {
            const signature = await signatureOf(screenshotForm({ activity_percent: '55' }));

            expect(signature).toBe(
                'v1=67e4140b260a1ce03f2655d0f86faa33d60e936ec0d591257d3090ef29a69a96'
            );
        });

        it('changes the signature for any field added to the form', async () => {
            const plain = await signatureOf(screenshotForm());
            const extended = await signatureOf(screenshotForm({ note: 'x' }));

            expect(extended).not.toBe(plain);
        });

        it('signs the image bytes it actually sends', async () => {
            const form = screenshotForm();
            form.set('image', new Blob([new Uint8Array([1, 2, 4])]), 'shot.png');

            expect(await signatureOf(form)).not.toBe(await signatureOf(screenshotForm()));
        });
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

        expect(result).toEqual({
            kind: 'http-error',
            status: 400,
            data: { code: 'signature_invalid' }
        });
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

            expect(result).toEqual({
                kind: 'http-error',
                status: 409,
                data: { code: 'signature_key_outdated' }
            });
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
            const form = new FormData();

            form.append('image', new Blob([new Uint8Array([9])]), 'shot.png');
            form.append('captured_at', 'x');

            await signedApi.post(`${PATH}/s1/screenshots`, { token: 'token-123', body: form });

            const second = fetchMock.mock.calls[1][1];

            expect(second.body).toBe(form);
            expect(second.headers['X-Signature-Key-Id']).toBe('key-2');
        });
    });
});
