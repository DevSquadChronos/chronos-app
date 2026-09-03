/**
 * Backend HTTP client for dtt-admin's auth API (contracts/backend-auth-api.md).
 * Owns the closed `AuthError` code set and the `Session`/`SessionSummary` shapes
 * from data-model.md. Only ever imported from main-process code.
 */

export type SignInMethod = 'password' | 'google';

/** Persisted, main-process-only session shape (data-model.md `Session`). */
export interface Session {
    token: string;
    memberId: string;
    email: string;
    signInMethod: SignInMethod;
    createdAt: string;
}

/** Renderer-visible, token-free view of a session (data-model.md `SessionSummary`). */
export interface SessionSummary {
    signedIn: boolean;
    email: string | null;
    signInMethod: SignInMethod | null;
}

/** Closed error-code set — never carries raw backend text (data-model.md `AuthError`). */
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
    id: string;
    email: string;
}

interface BackendTokenResponse {
    token: string;
    member: BackendMember;
}

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/** Base URL for dtt-admin's API. Overridable via `DTT_ADMIN_API_URL` (build.js define). */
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
        memberId: payload.member.id,
        email: payload.member.email,
        signInMethod,
        createdAt: new Date().toISOString()
    };
}

/** Derives the renderer-safe summary from a full session (or its absence). */
export function toSessionSummary(session: Session | null): SessionSummary {
    if (!session) {
        return { signedIn: false, email: null, signInMethod: null };
    }

    return { signedIn: true, email: session.email, signInMethod: session.signInMethod };
}

/** `POST /api/auth/login` (contracts/backend-auth-api.md). */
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

/** `POST /api/auth/google/exchange` — trades the one-time code for the real token. */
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

/** `GET /api/auth/me` — launch/resume-time session validation (FR-010). */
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

/** `POST /api/auth/logout` — best-effort, never blocks local sign-out. */
export async function revokeSession(token: string): Promise<void> {
    await backendFetch('/api/auth/logout', { method: 'POST', token });
}
