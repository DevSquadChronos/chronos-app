import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appEvents: Record<string, (...args: unknown[]) => unknown> = {};
const openExternal = vi.fn();

vi.mock('electron', () => ({
    app: {
        isDefaultProtocolClient: vi.fn().mockReturnValue(true),
        setAsDefaultProtocolClient: vi.fn(),
        on: vi.fn((event: string, cb: (...args: unknown[]) => unknown) => {
            appEvents[event] = cb;
        })
    },
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) }
}));

const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;

async function load() {
    return import('@/main/services/chronos-sso');
}

function openedUrl(call = 0): URL {
    return new URL(openExternal.mock.calls[call][0] as string);
}

async function flush() {
    await Promise.resolve();
    await Promise.resolve();
}

function callback(params: Record<string, string>): string {
    return `chronos-app://auth/callback?${new URLSearchParams(params).toString()}`;
}

describe('chronos-sso (DTT-201)', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();

        for (const key of Object.keys(appEvents)) {
            delete appEvents[key];
        }

        openExternal.mockReset().mockResolvedValue(undefined);
        process.env.DTT_ADMIN_API_URL = 'https://chronos.example.com';
    });

    afterEach(() => {
        vi.useRealTimers();
        delete process.env.DTT_ADMIN_API_URL;
    });

    describe('authorization request', () => {
        it('opens the Chronos authorize page with state, an S256 challenge and the callback', async () => {
            const { startSignIn } = await load();

            void startSignIn();
            await flush();

            expect(openExternal).toHaveBeenCalledTimes(1);
            const url = openedUrl();
            expect(url.origin).toBe('https://chronos.example.com');
            expect(url.pathname).toBe('/auth/desktop/authorize');
            expect(url.searchParams.get('state')).toMatch(BASE64URL_43);
            expect(url.searchParams.get('code_challenge')).toMatch(BASE64URL_43);
            expect(url.searchParams.get('code_challenge_method')).toBe('S256');
            expect(url.searchParams.get('redirect_uri')).toBe('chronos-app://auth/callback');
            expect(url.searchParams.has('code_verifier')).toBe(false);
        });

        it('uses a fresh state and challenge for every attempt', async () => {
            const { startSignIn } = await load();

            void startSignIn();
            await flush();
            void startSignIn();
            await flush();

            expect(openedUrl(0).searchParams.get('state')).not.toBe(
                openedUrl(1).searchParams.get('state')
            );
            expect(openedUrl(0).searchParams.get('code_challenge')).not.toBe(
                openedUrl(1).searchParams.get('code_challenge')
            );
        });

        it('derives the challenge with the RFC 7636 S256 transformation', async () => {
            const { challengeFor } = await load();

            expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
                'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
            );
        });
    });

    describe('callback', () => {
        it('returns the code with the verifier whose hash is the challenge it sent', async () => {
            const { startSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            const sent = openedUrl().searchParams;
            handleCallbackUrl(callback({ code: 'the-code', state: sent.get('state')! }));

            const settled = await result;
            expect(settled).toMatchObject({ kind: 'code', code: 'the-code' });
            const verifier = (settled as { codeVerifier: string }).codeVerifier;
            expect(verifier).toMatch(BASE64URL_43);
            expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
                sent.get('code_challenge')
            );
        });

        it('fails the attempt when a matching callback carries no code', async () => {
            const { startSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            handleCallbackUrl(callback({ state: openedUrl().searchParams.get('state')! }));

            await expect(result).resolves.toEqual({ kind: 'failed' });
        });

        it.each([
            ['a different state', callback({ code: 'c', state: 'not-the-state' })],
            ['no state', callback({ code: 'c' })],
            ['an unparsable url', 'not a url'],
            ['another host', 'chronos-app://evil/callback?code=c&state=STATE'],
            ['another path', 'chronos-app://auth/elsewhere?code=c&state=STATE'],
            ['another scheme', 'https://auth/callback?code=c&state=STATE']
        ])('ignores a callback with %s and keeps waiting', async (_label, raw) => {
            const { startSignIn, handleCallbackUrl } = await load();
            const settled = vi.fn();

            void startSignIn().then(settled);
            await flush();
            const state = openedUrl().searchParams.get('state')!;
            handleCallbackUrl(raw.replace('STATE', state));
            await flush();

            expect(settled).not.toHaveBeenCalled();

            handleCallbackUrl(callback({ code: 'real', state }));
            await flush();
            expect(settled).toHaveBeenCalledWith(expect.objectContaining({ code: 'real' }));
        });

        it('leaves a pending attempt alone when a Jira start link arrives', async () => {
            const { startSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            const state = openedUrl().searchParams.get('state')!;
            handleCallbackUrl('chronos-app://start-task?org=acme&task=1');
            handleCallbackUrl(callback({ code: 'the-code', state }));

            await expect(result).resolves.toMatchObject({ kind: 'code', code: 'the-code' });
        });

        it('ignores a callback when no attempt is pending', async () => {
            const { handleCallbackUrl } = await load();

            expect(() => handleCallbackUrl(callback({ code: 'c', state: 's' }))).not.toThrow();
        });

        it('ignores a second callback for an attempt that already settled', async () => {
            const { startSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            const state = openedUrl().searchParams.get('state')!;
            handleCallbackUrl(callback({ code: 'first', state }));
            handleCallbackUrl(callback({ code: 'second', state }));

            await expect(result).resolves.toMatchObject({ code: 'first' });
        });

        it('reads the callback from the open-url event', async () => {
            const { startSignIn } = await load();

            const result = startSignIn();
            await flush();
            const preventDefault = vi.fn();
            appEvents['open-url'](
                { preventDefault },
                callback({ code: 'c', state: openedUrl().searchParams.get('state')! })
            );

            await expect(result).resolves.toMatchObject({ kind: 'code', code: 'c' });
            expect(preventDefault).toHaveBeenCalled();
        });

        it('reads the callback from a second instance argv', async () => {
            const { startSignIn, handleSecondInstanceArgv } = await load();

            const result = startSignIn();
            await flush();
            handleSecondInstanceArgv([
                '/Applications/Chronos.exe',
                '--flag',
                callback({ code: 'c', state: openedUrl().searchParams.get('state')! })
            ]);

            await expect(result).resolves.toMatchObject({ kind: 'code', code: 'c' });
        });
    });

    describe('cancel, restart and timeout', () => {
        it('cancels the pending attempt and ignores its later callback', async () => {
            const { startSignIn, cancelSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            const state = openedUrl().searchParams.get('state')!;
            cancelSignIn();

            await expect(result).resolves.toEqual({ kind: 'cancelled' });
            expect(() => handleCallbackUrl(callback({ code: 'c', state }))).not.toThrow();
        });

        it('does nothing when cancelling with no attempt pending', async () => {
            const { cancelSignIn } = await load();

            expect(() => cancelSignIn()).not.toThrow();
        });

        it('supersedes the previous attempt when a new one starts', async () => {
            const { startSignIn, handleCallbackUrl } = await load();

            const first = startSignIn();
            await flush();
            const firstState = openedUrl(0).searchParams.get('state')!;
            const second = startSignIn();
            await flush();
            const secondState = openedUrl(1).searchParams.get('state')!;

            await expect(first).resolves.toEqual({ kind: 'cancelled' });

            handleCallbackUrl(callback({ code: 'old', state: firstState }));
            handleCallbackUrl(callback({ code: 'new', state: secondState }));
            await expect(second).resolves.toMatchObject({ code: 'new' });
        });

        it('ends the attempt as cancelled after five minutes', async () => {
            const { startSignIn } = await load();
            const settled = vi.fn();

            void startSignIn().then(settled);
            await flush();

            await vi.advanceTimersByTimeAsync(5 * 60 * 1000 - 1);
            expect(settled).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);
            expect(settled).toHaveBeenCalledWith({ kind: 'cancelled' });
        });

        it('clears the timeout once the attempt settles', async () => {
            const { startSignIn, cancelSignIn } = await load();

            void startSignIn();
            await flush();
            cancelSignIn();

            expect(vi.getTimerCount()).toBe(0);
        });
    });

    describe('opening the browser', () => {
        it('refuses to open anything when the Chronos URL is not http(s)', async () => {
            process.env.DTT_ADMIN_API_URL = 'file:///etc/passwd';
            const { startSignIn, handleCallbackUrl } = await load();

            await expect(startSignIn()).resolves.toEqual({ kind: 'open-failed' });
            expect(openExternal).not.toHaveBeenCalled();
            expect(vi.getTimerCount()).toBe(0);
            expect(() => handleCallbackUrl(callback({ code: 'c', state: 's' }))).not.toThrow();
        });

        it('fails the attempt when the browser cannot be opened', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => {});
            openExternal.mockRejectedValue(new Error('no browser'));
            const { startSignIn } = await load();

            await expect(startSignIn()).resolves.toEqual({ kind: 'open-failed' });
            expect(vi.getTimerCount()).toBe(0);
        });

        it('never logs the state, the code, the verifier or the callback url', async () => {
            const logged: unknown[] = [];

            for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
                vi.spyOn(console, method).mockImplementation((...args) => logged.push(...args));
            }

            const { startSignIn, handleCallbackUrl } = await load();

            const result = startSignIn();
            await flush();
            const state = openedUrl().searchParams.get('state')!;
            handleCallbackUrl(callback({ code: 'secret-code', state: 'wrong' }));
            handleCallbackUrl(callback({ code: 'secret-code', state }));
            const settled = (await result) as { codeVerifier: string };

            const text = logged.map(String).join(' ');
            expect(text).not.toContain(state);
            expect(text).not.toContain('secret-code');
            expect(text).not.toContain(settled.codeVerifier);
            expect(text).not.toContain('chronos-app://');
        });
    });
});
