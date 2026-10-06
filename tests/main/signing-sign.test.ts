import { describe, expect, it } from 'vitest';
import { digestJson, digestMultipart, signRequest } from '@/main/services/signing/sign';

const SIGNING_KEY = {
    keyId: 'key-1',
    key: 'c2VjcmV0LWtleS1mb3ItdGVzdHMtb25seS0zMmJ5dGVzIQ=='
};
const PATH = '/api/organizations/acme/tracking/sessions';
const BODY = '{"client_session_id":"s1"}';

function sign(body = BODY, path = PATH, method: 'POST' | 'PATCH' = 'POST') {
    return signRequest(SIGNING_KEY, method, path, digestJson(body));
}

describe('signing sign', () => {
    it('matches the pinned test vector', () => {
        expect(digestJson(BODY)).toBe(
            '4282b4896e172690d0b6db9abe68f15a2fbc610b16b8fce72426ae368bce419b'
        );
        expect(sign()).toEqual({
            'X-Signature': 'v1=339dbc3500f308f2c084f49564be8a3ea65ab5d61947ba2b236e8291fa66e46d',
            'X-Signature-Key-Id': 'key-1'
        });
    });

    it('is deterministic for the same input', () => {
        expect(sign()).toEqual(sign());
    });

    it('changes when the body changes by one byte', () => {
        expect(sign('{"client_session_id":"s2"}')['X-Signature']).not.toBe(sign()['X-Signature']);
    });

    it('changes when the path changes', () => {
        expect(sign(BODY, `${PATH}/other`)['X-Signature']).not.toBe(sign()['X-Signature']);
    });

    it('changes when the method changes', () => {
        expect(sign(BODY, PATH, 'PATCH')['X-Signature']).not.toBe(sign()['X-Signature']);
    });

    it('changes when the key changes', () => {
        const other = signRequest(
            { keyId: 'key-2', key: Buffer.from('another-secret-key').toString('base64') },
            'POST',
            PATH,
            digestJson(BODY)
        );

        expect(other['X-Signature']).not.toBe(sign()['X-Signature']);
    });

    describe('digestMultipart', () => {
        const fields = {
            captured_at: '2026-10-06T10:00:00+00:00',
            client_id: 'abc123',
            display_index: '0'
        };

        it('matches the pinned canonical digest', () => {
            expect(digestMultipart(fields, new Uint8Array([1, 2, 3]))).toBe(
                'fdd9392b0d24c694eb461e0001234805a6471539b7d31e63598ce5938267921b'
            );
        });

        it('does not depend on field order', () => {
            const reordered = {
                display_index: '0',
                client_id: 'abc123',
                captured_at: '2026-10-06T10:00:00+00:00'
            };

            expect(digestMultipart(reordered, new Uint8Array([1, 2, 3]))).toBe(
                digestMultipart(fields, new Uint8Array([1, 2, 3]))
            );
        });

        it('changes when an image byte changes', () => {
            expect(digestMultipart(fields, new Uint8Array([1, 2, 4]))).not.toBe(
                digestMultipart(fields, new Uint8Array([1, 2, 3]))
            );
        });

        it('changes when a metadata field changes', () => {
            expect(
                digestMultipart({ ...fields, display_index: '1' }, new Uint8Array([1, 2, 3]))
            ).not.toBe(digestMultipart(fields, new Uint8Array([1, 2, 3])));
        });
    });
});
