import type { BackendResult } from '../types/global';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRequestOptions {
    body?: unknown;
    token?: string;
}

export function apiBaseUrl(): string {
    return process.env.DTT_ADMIN_API_URL || DEFAULT_API_BASE_URL;
}

async function request<T>(
    method: HttpMethod,
    path: string,
    options: ApiRequestOptions = {}
): Promise<BackendResult<T>> {
    let response: Response;

    try {
        response = await fetch(`${apiBaseUrl()}${path}`, {
            method,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
            },
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined
        });
    } catch {
        return { kind: 'network-error' };
    }

    if (!response.ok) {
        return { kind: 'http-error', status: response.status };
    }

    try {
        const data = (await response.json()) as T;
        return { kind: 'success', data };
    } catch {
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
