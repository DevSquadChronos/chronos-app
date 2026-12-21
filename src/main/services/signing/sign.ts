import { createHash, createHmac } from 'node:crypto';
import type { SignatureHeaders, SigningKey } from '@/main/types/signing';

export type SignedMethod = 'POST' | 'PATCH';

const SIGNATURE_VERSION = 'v1';

function sha256Hex(data: string | Uint8Array): string {
    return createHash('sha256').update(data).digest('hex');
}

function byCodeUnit(a: string, b: string): number {
    if (a === b) {
        return 0;
    }

    return a < b ? -1 : 1;
}

export function digestJson(body: string): string {
    return sha256Hex(body);
}

export function digestMultipart(
    fields: Record<string, string>,
    files: Record<string, Uint8Array>
): string {
    const lines = [
        ...Object.keys(fields)
            .sort(byCodeUnit)
            .map((name) => `${name}=${fields[name]}`),
        ...Object.keys(files)
            .sort(byCodeUnit)
            .map((name) => `${name}_sha256=${sha256Hex(files[name])}`)
    ];

    return sha256Hex(lines.join('\n'));
}

export function signRequest(
    signingKey: SigningKey,
    method: SignedMethod,
    path: string,
    bodyDigest: string
): SignatureHeaders {
    const signature = createHmac('sha256', Buffer.from(signingKey.key, 'base64'))
        .update(`${SIGNATURE_VERSION}\n${method}\n${path}\n${bodyDigest}`)
        .digest('hex');

    return {
        'X-Signature': `${SIGNATURE_VERSION}=${signature}`,
        'X-Signature-Key-Id': signingKey.keyId
    };
}
