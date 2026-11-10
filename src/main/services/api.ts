import type { BaseError } from '@/contracts/errors';
import type { BackendResult, Outcome } from '@/main/types/global';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRequestOptions {
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
}

export function apiBaseUrl(): string {
    return process.env.DTT_ADMIN_API_URL || DEFAULT_API_BASE_URL;
}

export function toBackendTimestamp(isoTimestamp: string): string {
    return isoTimestamp.replace(/\.\d{3}Z$/, '+00:00').replace(/Z$/, '+00:00');
}

export function organizationPath(slug: string, suffix: string): string {
    return `/api/organizations/${encodeURIComponent(slug)}${suffix}`;
}

export function toOutcome<Data, Value, Code extends string>(
    result: BackendResult<Data>,
    map: {
        value: (data: Data) => Value;
        networkError: Code;
        httpError: (status: number) => Code;
    }
): Outcome<Value, BaseError<Code>> {
    switch (result.kind) {
        case 'success':
            return { ok: true, value: map.value(result.data) };
        case 'network-error':
            return { ok: false, error: { code: map.networkError } };
        case 'http-error':
            return { ok: false, error: { code: map.httpError(result.status) } };
    }
}

class BodyTimeoutError extends Error {}

class BodyDroppedError extends Error {}

function isTimeout(error: unknown): boolean {
    return error instanceof Error && error.name === 'TimeoutError';
}

function isCutOff(error: unknown): boolean {
    return error instanceof TypeError && error.message === 'terminated';
}

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch (error) {
        if (isTimeout(error)) throw new BodyTimeoutError();

        return undefined;
    }
}

async function request<T>(
    method: HttpMethod,
    path: string,
    options: ApiRequestOptions = {}
): Promise<BackendResult<T>> {
    let response: Response;
    const sendsForm = options.body instanceof FormData;

    try {
        response = await fetch(`${apiBaseUrl()}${path}`, {
            method,
            ...(options.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
            headers: {
                ...(sendsForm ? {} : { 'Content-Type': 'application/json' }),
                Accept: 'application/json',
                ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
                ...options.headers
            },
            body: sendsForm
                ? (options.body as FormData)
                : typeof options.body === 'string'
                  ? options.body
                  : options.body !== undefined
                    ? JSON.stringify(options.body)
                    : undefined
        });
    } catch (error) {
        console.error('[api]', method, path, 'network error', error);
        return isTimeout(error)
            ? { kind: 'network-error', timedOut: true }
            : { kind: 'network-error' };
    }

    if (!response.ok) {
        console.error('[api]', method, path, response.status, response.statusText);
    }

    try {
        return await readResponse<T>(response, options.timeoutMs !== undefined);
    } catch (error) {
        if (error instanceof BodyTimeoutError) {
            console.error('[api]', method, path, 'timed out reading the answer');
            return { kind: 'network-error', timedOut: true };
        }

        if (error instanceof BodyDroppedError) {
            console.error('[api]', method, path, 'the answer was cut off');
            return { kind: 'network-error' };
        }

        throw error;
    }
}

async function readResponse<T>(response: Response, strictBody: boolean): Promise<BackendResult<T>> {
    if (!response.ok) {
        return { kind: 'http-error', status: response.status, data: await readJson(response) };
    }

    if (response.status === 204) {
        return { kind: 'success', data: undefined as T };
    }

    try {
        const data = (await response.json()) as T;
        return { kind: 'success', data };
    } catch (error) {
        if (response.status === 202) return { kind: 'success', data: undefined as T };

        if (isTimeout(error)) throw new BodyTimeoutError();

        if (strictBody && isCutOff(error)) throw new BodyDroppedError();

        if (response.status === 201) return { kind: 'success', data: undefined as T };

        return { kind: 'http-error', status: response.status };
    }
}

export const api = {
    get: <T>(path: string, options?: ApiRequestOptions) => request<T>('GET', path, options),
    post: <T>(path: string, options?: ApiRequestOptions) => request<T>('POST', path, options),
    put: <T>(path: string, options?: ApiRequestOptions) => request<T>('PUT', path, options),
    patch: <T>(path: string, options?: ApiRequestOptions) => request<T>('PATCH', path, options),
    delete: <T>(path: string, options?: ApiRequestOptions) => request<T>('DELETE', path, options)
};
