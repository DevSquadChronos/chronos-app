import type { BaseError } from '@/contracts/errors';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { recordServerDate } from '@/main/services/clock';
import type { BackendResult, Outcome } from '@/main/types/global';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export const APP_VERSION_HEADER = 'X-Chronos-App-Version';

let upgradeRequiredHandler: (() => void) | null = null;

/** Called on every 426: the server no longer accepts this app version. */
export function onUpgradeRequired(handler: (() => void) | null): void {
    upgradeRequiredHandler = handler;
}

function appVersionHeader(): Record<string, string> {
    const version = process.env.CHRONOS_APP_VERSION;

    return version ? { [APP_VERSION_HEADER]: version } : {};
}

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
        httpError: (status: number, data: unknown) => Code;
    }
): Outcome<Value, BaseError<Code>> {
    switch (result.kind) {
        case 'success':
            return { ok: true, value: map.value(result.data) };
        case 'network-error':
            return { ok: false, error: { code: map.networkError } };
        case 'http-error':
            return { ok: false, error: { code: map.httpError(result.status, result.data) } };
    }
}

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return undefined;
    }
}

function learnServerTime(response: Response, sentMono: number): void {
    const receivedMono = performance.now();
    const dateHeader =
        typeof response.headers?.get === 'function' ? response.headers.get('date') : null;

    recordServerDate(dateHeader, sentMono, receivedMono);
}

async function request<T>(
    method: HttpMethod,
    path: string,
    options: ApiRequestOptions = {}
): Promise<BackendResult<T>> {
    let response: Response;
    const sendsForm = options.body instanceof FormData;
    const sentMono = performance.now();

    try {
        response = await fetch(`${apiBaseUrl()}${path}`, {
            method,
            ...(options.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
            headers: {
                ...(sendsForm ? {} : { 'Content-Type': 'application/json' }),
                Accept: 'application/json',
                ...appVersionHeader(),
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

        return { kind: 'network-error' };
    }

    learnServerTime(response, sentMono);

    if (!response.ok) {
        console.error('[api]', method, path, response.status, response.statusText);

        if (response.status === HTTP_STATUS.UPGRADE_REQUIRED) {
            upgradeRequiredHandler?.();
        }

        return { kind: 'http-error', status: response.status, data: await readJson(response) };
    }

    if (response.status === 204) {
        return { kind: 'success', data: undefined as T };
    }

    if (response.status === 201) {
        return { kind: 'success', data: (await readJson(response)) as T };
    }

    try {
        const data = (await response.json()) as T;

        return { kind: 'success', data };
    } catch {
        if (response.status === 202) {
            return { kind: 'success', data: undefined as T };
        }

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
