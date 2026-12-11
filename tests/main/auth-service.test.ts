import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();

vi.mock('@/main/services/api', () => ({
    api: {
        get: (...args: unknown[]) => get(...args),
        post: (...args: unknown[]) => post(...args)
    }
}));

const MEMBER = { id: 42, email: 'member@example.com', name: 'Member', avatar: null };

describe('exchangeAuthorizationCode (DTT-201)', () => {
    beforeEach(() => {
        post.mockReset();
    });

    it('redeems the code with its verifier at the desktop token endpoint, unauthenticated', async () => {
        post.mockResolvedValue({ kind: 'success', data: { token: 't', member: MEMBER } });
        const { exchangeAuthorizationCode } = await import('@/main/services/auth');

        await exchangeAuthorizationCode('the-code', 'the-verifier');

        expect(post).toHaveBeenCalledWith('/api/auth/desktop/token', {
            body: { code: 'the-code', code_verifier: 'the-verifier' }
        });
    });

    it('turns the token response into a chronos session', async () => {
        post.mockResolvedValue({ kind: 'success', data: { token: 't', member: MEMBER } });
        const { exchangeAuthorizationCode } = await import('@/main/services/auth');

        const result = await exchangeAuthorizationCode('c', 'v');

        expect(result).toEqual({
            ok: true,
            value: {
                token: 't',
                userId: '42',
                email: 'member@example.com',
                name: 'Member',
                avatar: null,
                signInMethod: 'chronos',
                createdAt: expect.any(String)
            }
        });
    });

    it('fills a missing name and avatar with null in the session', async () => {
        post.mockResolvedValue({
            kind: 'success',
            data: { token: 't', member: { id: 7, email: 'bare@example.com' } }
        });
        const { exchangeAuthorizationCode } = await import('@/main/services/auth');

        const result = await exchangeAuthorizationCode('c', 'v');

        expect(result).toMatchObject({
            ok: true,
            value: { userId: '7', name: null, avatar: null }
        });
    });

    it.each([400, 422, 429, 500])('reports any %s refusal as sign_in_failed', async (status) => {
        post.mockResolvedValue({ kind: 'http-error', status, message: 'x' });
        const { exchangeAuthorizationCode } = await import('@/main/services/auth');

        await expect(exchangeAuthorizationCode('c', 'v')).resolves.toEqual({
            ok: false,
            error: { code: 'sign_in_failed' }
        });
    });

    it('reports an unreachable server as network_error', async () => {
        post.mockResolvedValue({ kind: 'network-error', message: 'offline' });
        const { exchangeAuthorizationCode } = await import('@/main/services/auth');

        await expect(exchangeAuthorizationCode('c', 'v')).resolves.toEqual({
            ok: false,
            error: { code: 'network_error' }
        });
    });
});

describe('validateSession', () => {
    beforeEach(() => {
        get.mockReset();
    });

    it('checks the stored token against the current member profile', async () => {
        get.mockResolvedValue({ kind: 'success', data: { member: MEMBER } });
        const { validateSession } = await import('@/main/services/auth');

        await validateSession('stored-token');

        expect(get).toHaveBeenCalledWith('/api/auth/me', { token: 'stored-token' });
    });

    it('returns the refreshed member profile when the token is still valid', async () => {
        get.mockResolvedValue({ kind: 'success', data: { member: MEMBER } });
        const { validateSession } = await import('@/main/services/auth');

        await expect(validateSession('t')).resolves.toEqual({ ok: true, value: MEMBER });
    });

    it('reports a 401 as session_expired', async () => {
        get.mockResolvedValue({ kind: 'http-error', status: 401, message: 'x' });
        const { validateSession } = await import('@/main/services/auth');

        await expect(validateSession('t')).resolves.toEqual({
            ok: false,
            error: { code: 'session_expired' }
        });
    });

    it.each([403, 404, 500])(
        'reports a %s as unknown_error without signing out',
        async (status) => {
            get.mockResolvedValue({ kind: 'http-error', status, message: 'x' });
            const { validateSession } = await import('@/main/services/auth');

            await expect(validateSession('t')).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        }
    );

    it('reports an unreachable server as network_error', async () => {
        get.mockResolvedValue({ kind: 'network-error', message: 'offline' });
        const { validateSession } = await import('@/main/services/auth');

        await expect(validateSession('t')).resolves.toEqual({
            ok: false,
            error: { code: 'network_error' }
        });
    });
});

describe('revokeSession', () => {
    beforeEach(() => {
        post.mockReset();
    });

    it('posts the logout with the session token', async () => {
        post.mockResolvedValue({ kind: 'success', data: undefined });
        const { revokeSession } = await import('@/main/services/auth');

        await revokeSession('stored-token');

        expect(post).toHaveBeenCalledWith('/api/auth/logout', { token: 'stored-token' });
    });
});

describe('toSessionSummary', () => {
    it('reports a signed-out summary when there is no session', async () => {
        const { toSessionSummary } = await import('@/main/services/auth');

        expect(toSessionSummary(null)).toEqual({
            signedIn: false,
            email: null,
            name: null,
            avatar: null,
            signInMethod: null
        });
    });

    it('exposes the profile fields of a session but never its token', async () => {
        const { toSessionSummary } = await import('@/main/services/auth');

        const summary = toSessionSummary({
            token: 'secret-token',
            userId: '42',
            email: 'member@example.com',
            name: 'Member',
            avatar: 'https://example.com/a.png',
            signInMethod: 'chronos',
            createdAt: '2026-11-17T00:00:00.000Z'
        });

        expect(summary).toEqual({
            signedIn: true,
            email: 'member@example.com',
            name: 'Member',
            avatar: 'https://example.com/a.png',
            signInMethod: 'chronos'
        });
        expect(JSON.stringify(summary)).not.toContain('secret-token');
    });
});
