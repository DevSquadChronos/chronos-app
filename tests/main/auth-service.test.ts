import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();

vi.mock('@/main/services/api', () => ({
    api: { post: (...args: unknown[]) => post(...args) }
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
