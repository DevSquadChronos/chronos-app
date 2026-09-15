import type { BackendMember, BackendTokenResponse, Session } from '../types/models';
import type { BackendResult, Outcome } from '../types/global';
import {
    AUTH_ERROR_CODE,
    type AuthError,
    type SessionSummary,
    type SignInMethod
} from '../../contracts/auth';
import { HTTP_STATUS } from '../constants/http-status';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export function apiBaseUrl(): string {
    return process.env.DTT_ADMIN_API_URL || DEFAULT_API_BASE_URL;
}

export async function backendFetch<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown; token?: string }
): Promise<BackendResult<T>> {
    let response: Response;

    try {
        response = await fetch(`${apiBaseUrl()}${path}`, {
            method: init.method,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(init.token ? { Authorization: `Bearer ${init.token}` } : {})
            },
            body: init.body !== undefined ? JSON.stringify(init.body) : undefined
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

function toSession(payload: BackendTokenResponse, signInMethod: SignInMethod): Session {
    return {
        token: payload.token,
        memberId: String(payload.member.id),
        email: payload.member.email,
        name: payload.member.name ?? null,
        avatar: payload.member.avatar ?? null,
        signInMethod,
        createdAt: new Date().toISOString()
    };
}

export function toSessionSummary(session: Session | null): SessionSummary {
    if (!session) {
        return { signedIn: false, email: null, name: null, avatar: null, signInMethod: null };
    }

    return {
        signedIn: true,
        email: session.email,
        name: session.name,
        avatar: session.avatar,
        signInMethod: session.signInMethod
    };
}

export async function signInWithPassword(
    email: string,
    password: string
): Promise<Outcome<Session, AuthError>> {
    const result = await backendFetch<BackendTokenResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toSession(result.data, 'password') };
        case 'network-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            if (result.status === HTTP_STATUS.FORBIDDEN) {
                return { ok: false, error: { code: AUTH_ERROR_CODE.EMAIL_NOT_VERIFIED } };
            }
            if (
                result.status === HTTP_STATUS.UNAUTHORIZED ||
                result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY
            ) {
                return { ok: false, error: { code: AUTH_ERROR_CODE.INVALID_CREDENTIALS } };
            }
            return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
    }
}

export async function exchangeGoogleCode(code: string): Promise<Outcome<Session, AuthError>> {
    const result = await backendFetch<BackendTokenResponse>('/api/auth/google/exchange', {
        method: 'POST',
        body: { code }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toSession(result.data, 'google') };
        case 'network-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
    }
}

export async function validateSession(token: string): Promise<Outcome<BackendMember, AuthError>> {
    const result = await backendFetch<{ member: BackendMember }>('/api/auth/me', {
        method: 'GET',
        token
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: result.data.member };
        case 'network-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            if (result.status === HTTP_STATUS.UNAUTHORIZED) {
                return { ok: false, error: { code: AUTH_ERROR_CODE.SESSION_EXPIRED } };
            }
            return { ok: false, error: { code: AUTH_ERROR_CODE.UNKNOWN_ERROR } };
    }
}

export async function revokeSession(token: string): Promise<void> {
    await backendFetch('/api/auth/logout', { method: 'POST', token });
}
