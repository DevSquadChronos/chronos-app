import { AUTH_ERROR_CODE } from '@/contracts/auth';
import type { AuthError, SessionSummary, SignInMethod } from '@/contracts/auth';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { TrustedDate } from '@/main/services/clock';
import type { Outcome } from '@/main/types/global';
import type { BackendMember, BackendTokenResponse, Session } from '@/main/types/models';
import { api } from './api';

function toSession(payload: BackendTokenResponse, signInMethod: SignInMethod): Session {
    return {
        token: payload.token,
        userId: String(payload.member.id),
        email: payload.member.email,
        name: payload.member.name ?? null,
        avatar: payload.member.avatar ?? null,
        signInMethod,
        createdAt: new TrustedDate().toISOString()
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

export async function exchangeAuthorizationCode(
    code: string,
    codeVerifier: string
): Promise<Outcome<Session, AuthError>> {
    const result = await api.post<BackendTokenResponse>('/api/auth/desktop/token', {
        body: { code, code_verifier: codeVerifier }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: toSession(result.data, 'chronos') };
        case 'network-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.NETWORK_ERROR } };
        case 'http-error':
            return { ok: false, error: { code: AUTH_ERROR_CODE.SIGN_IN_FAILED } };
    }
}

export async function validateSession(token: string): Promise<Outcome<BackendMember, AuthError>> {
    const result = await api.get<{ member: BackendMember }>('/api/auth/me', { token });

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
    await api.post('/api/auth/logout', { token });
}
