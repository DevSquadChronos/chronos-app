export type SignInMethod = 'password' | 'google';

export interface Session {
    token: string;
    memberId: string;
    email: string;
    signInMethod: SignInMethod;
    createdAt: string;
}

export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    signInMethod: SignInMethod | null;
}

export type AuthErrorCode =
    | 'invalid_credentials'
    | 'email_not_verified'
    | 'google_no_account'
    | 'google_cancelled'
    | 'network_error'
    | 'session_expired'
    | 'unknown_error';

export interface AuthError {
    code: AuthErrorCode;
}

export type AuthOutcome<T> = { ok: true; value: T } | { ok: false; error: AuthError };

interface BackendMember {
    // dtt-admin's MemberResource serializes `id` as the Eloquent model's
    // integer primary key (JSON number), not a string — normalize to string
    // when building a Session (see toSession), since a restored session's
    // memberId must round-trip through JSON.parse the same way it went in.
    id: string | number;
    email: string;
}

interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export function apiBaseUrl(): string {
    return process.env.DTT_ADMIN_API_URL || DEFAULT_API_BASE_URL;
}

type BackendResult<T> =
    | { kind: 'success'; data: T }
    | { kind: 'http-error'; status: number }
    | { kind: 'network-error' };

async function backendFetch<T>(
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
        signInMethod,
        createdAt: new Date().toISOString()
    };
}

export function toSessionSummary(session: Session | null): SessionSummary {
    if (!session) {
        return { signedIn: false, email: null, signInMethod: null };
    }

    return { signedIn: true, email: session.email, signInMethod: session.signInMethod };
}

export async function signInWithPassword(
    email: string,
    password: string
): Promise<AuthOutcome<Session>> {
    const result = await backendFetch<BackendTokenResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toSession(result.data, 'password') };
        case 'network-error':
            return { ok: false, error: { code: 'network_error' } };
        case 'http-error':
            if (result.status === 403) {
                return { ok: false, error: { code: 'email_not_verified' } };
            }
            if (result.status === 401 || result.status === 422) {
                return { ok: false, error: { code: 'invalid_credentials' } };
            }
            return { ok: false, error: { code: 'unknown_error' } };
    }
}

export async function exchangeGoogleCode(code: string): Promise<AuthOutcome<Session>> {
    const result = await backendFetch<BackendTokenResponse>('/api/auth/google/exchange', {
        method: 'POST',
        body: { code }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toSession(result.data, 'google') };
        case 'network-error':
            return { ok: false, error: { code: 'network_error' } };
        case 'http-error':
            return { ok: false, error: { code: 'unknown_error' } };
    }
}

export async function validateSession(token: string): Promise<AuthOutcome<BackendMember>> {
    const result = await backendFetch<{ member: BackendMember }>('/api/auth/me', {
        method: 'GET',
        token
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: result.data.member };
        case 'network-error':
            return { ok: false, error: { code: 'network_error' } };
        case 'http-error':
            if (result.status === 401) {
                return { ok: false, error: { code: 'session_expired' } };
            }
            return { ok: false, error: { code: 'unknown_error' } };
    }
}

export async function revokeSession(token: string): Promise<void> {
    await backendFetch('/api/auth/logout', { method: 'POST', token });
}
