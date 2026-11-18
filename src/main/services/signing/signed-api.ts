import { HTTP_STATUS } from '@/main/constants/http-status';
import { api } from '@/main/services/api';
import type { BackendResult } from '@/main/types/global';
import type { SigningKey } from '@/main/types/signing';
import { getSigningKey, refreshSigningKey } from './key';
import { digestJson, digestMultipart, signRequest } from './sign';
import type { SignedMethod } from './sign';

export interface SignedRequestOptions {
    token: string;
    body: unknown;
}

interface PreparedBody {
    body: unknown;
    bodyDigest: string;
}

async function multipartDigest(form: FormData): Promise<string> {
    const fields: Record<string, string> = {};
    const files: Record<string, Uint8Array> = {};

    for (const [name, value] of form.entries()) {
        if (typeof value === 'string') {
            fields[name] = value;
        } else {
            files[name] = new Uint8Array(await value.arrayBuffer());
        }
    }

    return digestMultipart(fields, files);
}

async function prepareBody(raw: unknown): Promise<PreparedBody> {
    if (raw instanceof FormData) {
        return { body: raw, bodyDigest: await multipartDigest(raw) };
    }

    const body = JSON.stringify(raw);

    return { body, bodyDigest: digestJson(body) };
}

function sendWithKey<T>(
    method: SignedMethod,
    path: string,
    token: string,
    prepared: PreparedBody,
    signingKey: SigningKey
): Promise<BackendResult<T>> {
    const request = method === 'POST' ? api.post : api.patch;

    return request<T>(path, {
        token,
        body: prepared.body,
        headers: signRequest(signingKey, method, path, prepared.bodyDigest)
    });
}

async function send<T>(
    method: SignedMethod,
    path: string,
    options: SignedRequestOptions
): Promise<BackendResult<T>> {
    const keyResult = await getSigningKey(options.token);

    if (keyResult.kind !== 'success') {
        return keyResult;
    }

    const prepared = await prepareBody(options.body);
    const result = await sendWithKey<T>(method, path, options.token, prepared, keyResult.data);

    if (result.kind !== 'http-error' || result.status !== HTTP_STATUS.CONFLICT) {
        return result;
    }

    console.error('[signing] key outdated, refreshing', method, path);

    const refreshed = await refreshSigningKey(options.token);

    if (refreshed.kind !== 'success') {
        return refreshed;
    }

    return sendWithKey<T>(method, path, options.token, prepared, refreshed.data);
}

export const signedApi = {
    post: <T>(path: string, options: SignedRequestOptions) => send<T>('POST', path, options),
    patch: <T>(path: string, options: SignedRequestOptions) => send<T>('PATCH', path, options)
};
