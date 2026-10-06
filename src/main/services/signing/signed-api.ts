import { HTTP_STATUS } from '@/main/constants/http-status';
import type { BackendResult } from '@/main/types/global';
import type { SigningKey } from '@/main/types/signing';
import { api } from '@/main/services/api';
import { getSigningKey, refreshSigningKey } from './key';
import { digestJson, digestMultipart, signRequest, type SignedMethod } from './sign';

export interface SignedRequestOptions {
    token: string;
    body: unknown;
    multipart?: { fields: Record<string, string>; imageBytes: Uint8Array };
}

function sendWithKey<T>(
    method: SignedMethod,
    path: string,
    options: SignedRequestOptions,
    signingKey: SigningKey
): Promise<BackendResult<T>> {
    const { multipart } = options;
    const body = multipart ? options.body : JSON.stringify(options.body);
    const bodyDigest = multipart
        ? digestMultipart(multipart.fields, multipart.imageBytes)
        : digestJson(body as string);
    const request = method === 'POST' ? api.post : api.patch;

    return request<T>(path, {
        token: options.token,
        body,
        headers: signRequest(signingKey, method, path, bodyDigest)
    });
}

async function send<T>(
    method: SignedMethod,
    path: string,
    options: SignedRequestOptions
): Promise<BackendResult<T>> {
    const keyResult = await getSigningKey(options.token);

    if (keyResult.kind !== 'success') return keyResult;

    const result = await sendWithKey<T>(method, path, options, keyResult.data);

    if (result.kind !== 'http-error' || result.status !== HTTP_STATUS.CONFLICT) return result;

    console.error('[signing] key outdated, refreshing', method, path);

    const refreshed = await refreshSigningKey(options.token);

    if (refreshed.kind !== 'success') return refreshed;

    return sendWithKey<T>(method, path, options, refreshed.data);
}

export const signedApi = {
    post: <T>(path: string, options: SignedRequestOptions) => send<T>('POST', path, options),
    patch: <T>(path: string, options: SignedRequestOptions) => send<T>('PATCH', path, options)
};
