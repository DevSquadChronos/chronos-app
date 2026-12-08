export interface SigningKey {
    keyId: string;
    key: string;
}

export type SignatureHeaders = {
    'X-Signature': string;
    'X-Signature-Key-Id': string;
};
