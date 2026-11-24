import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { TIMEZONE_ERROR_CODE } from '@/contracts/timezone';

const readSession = vi.fn();
const clearSession = vi.fn();
const readTimezoneState = vi.fn();
const saveTimezone = vi.fn();
const applyEffectiveTimezone = vi.fn();
const getEffectiveTimezone = vi.fn();
const isKnownOrganization = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/timezone', () => ({
    readTimezoneState: (...args: unknown[]) => readTimezoneState(...args),
    saveTimezone: (...args: unknown[]) => saveTimezone(...args)
}));

vi.mock('@/main/services/effective-timezone', () => ({
    applyEffectiveTimezone: (...args: unknown[]) => applyEffectiveTimezone(...args),
    getEffectiveTimezone: (...args: unknown[]) => getEffectiveTimezone(...args)
}));

vi.mock('@/main/services/workspace', () => ({
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const STATE = {
    custom: 'America/Sao_Paulo',
    organization: 'America/New_York',
    effective: 'America/Sao_Paulo'
};

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

async function register(win = createWindow()) {
    const { registerTimezoneHandlers } = await import('@/main/ipc/timezone');
    const handlers: Record<string, Handler> = {};

    registerTimezoneHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('timezone IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        [
            readSession,
            clearSession,
            readTimezoneState,
            saveTimezone,
            applyEffectiveTimezone,
            getEffectiveTimezone,
            isKnownOrganization
        ].forEach((mock) => mock.mockReset());
        readSession.mockReturnValue({ token: 'token-123' });
        isKnownOrganization.mockReturnValue(true);
    });

    it('registers its three channels', async () => {
        const handlers = await register();

        expect(Object.keys(handlers).sort()).toEqual([
            'timezone:get-effective',
            'timezone:get-state',
            'timezone:set'
        ]);
    });

    describe('timezone:get-effective', () => {
        it('answers from the cache without a request', async () => {
            getEffectiveTimezone.mockReturnValue('Asia/Tokyo');
            const handlers = await register();

            expect(await handlers['timezone:get-effective']({})).toBe('Asia/Tokyo');
            expect(readTimezoneState).not.toHaveBeenCalled();
        });
    });

    describe('timezone:get-state', () => {
        it.each([
            ['a missing payload', undefined],
            ['a non-object payload', 'atlas-labs'],
            ['a missing slug', {}],
            ['a non-string slug', { organizationSlug: 42 }],
            ['an empty slug', { organizationSlug: '' }],
            ['a traversal slug', { organizationSlug: '../../api/auth/me' }],
            ['an uppercase slug', { organizationSlug: 'Atlas' }],
            ['an over-long slug', { organizationSlug: 'a'.repeat(65) }]
        ])('rejects %s without calling the backend', async (_label, payload) => {
            const handlers = await register();

            expect(await handlers['timezone:get-state']({}, payload)).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR }
            });
            expect(readTimezoneState).not.toHaveBeenCalled();
        });

        it('rejects an organization main does not know', async () => {
            isKnownOrganization.mockReturnValue(false);
            const handlers = await register();

            expect(
                await handlers['timezone:get-state']({}, { organizationSlug: 'other-org' })
            ).toEqual({ ok: false, error: { code: TIMEZONE_ERROR_CODE.FORBIDDEN } });
            expect(readTimezoneState).not.toHaveBeenCalled();
        });

        it('returns the state and applies the effective timezone app-wide', async () => {
            readTimezoneState.mockResolvedValue({ ok: true, value: STATE });
            const handlers = await register();

            const result = await handlers['timezone:get-state']({}, { organizationSlug: 'atlas' });

            expect(result).toEqual({ ok: true, state: STATE });
            expect(readTimezoneState).toHaveBeenCalledWith('token-123', 'atlas');
            expect(applyEffectiveTimezone).toHaveBeenCalledWith('America/Sao_Paulo');
        });

        it('fails with session_expired and no request when signed out', async () => {
            readSession.mockReturnValue(null);
            const handlers = await register();

            expect(await handlers['timezone:get-state']({}, { organizationSlug: 'atlas' })).toEqual(
                { ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } }
            );
            expect(readTimezoneState).not.toHaveBeenCalled();
        });

        it('passes a backend failure through and leaves the timezone alone', async () => {
            readTimezoneState.mockResolvedValue({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.RATE_LIMITED }
            });
            const handlers = await register();

            expect(await handlers['timezone:get-state']({}, { organizationSlug: 'atlas' })).toEqual(
                { ok: false, error: { code: TIMEZONE_ERROR_CODE.RATE_LIMITED } }
            );
            expect(applyEffectiveTimezone).not.toHaveBeenCalled();
        });

        it('signs out on an invalid session', async () => {
            readTimezoneState.mockResolvedValue({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.SESSION_EXPIRED }
            });
            const win = createWindow();
            const handlers = await register(win);

            await handlers['timezone:get-state']({}, { organizationSlug: 'atlas' });

            expect(clearSession).toHaveBeenCalled();
        });

        it.each([
            TIMEZONE_ERROR_CODE.FORBIDDEN,
            TIMEZONE_ERROR_CODE.NOT_FOUND,
            TIMEZONE_ERROR_CODE.RATE_LIMITED,
            TIMEZONE_ERROR_CODE.NETWORK_ERROR
        ])('does not sign out on %s', async (code) => {
            readTimezoneState.mockResolvedValue({ ok: false, error: { code } });
            const handlers = await register();

            await handlers['timezone:get-state']({}, { organizationSlug: 'atlas' });

            expect(clearSession).not.toHaveBeenCalled();
        });
    });

    describe('timezone:set', () => {
        it('saves a timezone and applies the answer without a refetch', async () => {
            saveTimezone.mockResolvedValue({ ok: true, value: STATE });
            const handlers = await register();

            const result = await handlers['timezone:set'](
                {},
                { organizationSlug: 'atlas', timezone: 'America/Sao_Paulo' }
            );

            expect(result).toEqual({ ok: true, state: STATE });
            expect(saveTimezone).toHaveBeenCalledWith('token-123', 'atlas', 'America/Sao_Paulo');
            expect(readTimezoneState).not.toHaveBeenCalled();
            expect(applyEffectiveTimezone).toHaveBeenCalledWith('America/Sao_Paulo');
        });

        it('clears the personal timezone with an explicit null', async () => {
            const following = {
                custom: null,
                organization: 'America/New_York',
                effective: 'America/New_York'
            };

            saveTimezone.mockResolvedValue({ ok: true, value: following });
            const handlers = await register();

            const result = await handlers['timezone:set'](
                {},
                { organizationSlug: 'atlas', timezone: null }
            );

            expect(result).toEqual({ ok: true, state: following });
            expect(saveTimezone).toHaveBeenCalledWith('token-123', 'atlas', null);
            expect(applyEffectiveTimezone).toHaveBeenCalledWith('America/New_York');
        });

        it.each([
            ['a missing timezone key', { organizationSlug: 'atlas' }],
            ['an undefined timezone', { organizationSlug: 'atlas', timezone: undefined }],
            ['a numeric timezone', { organizationSlug: 'atlas', timezone: 5 }],
            ['an empty timezone', { organizationSlug: 'atlas', timezone: '' }],
            ['an over-long timezone', { organizationSlug: 'atlas', timezone: 'A'.repeat(65) }],
            ['a timezone with spaces', { organizationSlug: 'atlas', timezone: 'Asia/ Tokyo' }],
            ['a bad slug', { organizationSlug: '../x', timezone: 'Asia/Tokyo' }],
            ['an array payload', ['atlas', 'Asia/Tokyo']]
        ])('rejects %s without calling the backend', async (_label, payload) => {
            const handlers = await register();

            expect(await handlers['timezone:set']({}, payload)).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR }
            });
            expect(saveTimezone).not.toHaveBeenCalled();
        });

        it('rejects an organization main does not know', async () => {
            isKnownOrganization.mockReturnValue(false);
            const handlers = await register();

            expect(
                await handlers['timezone:set'](
                    {},
                    { organizationSlug: 'other-org', timezone: 'Asia/Tokyo' }
                )
            ).toEqual({ ok: false, error: { code: TIMEZONE_ERROR_CODE.FORBIDDEN } });
            expect(saveTimezone).not.toHaveBeenCalled();
        });

        it('sends a legacy alias through untouched and reports the rejection', async () => {
            saveTimezone.mockResolvedValue({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.INVALID_TIMEZONE }
            });
            const handlers = await register();

            const result = await handlers['timezone:set'](
                {},
                { organizationSlug: 'atlas', timezone: 'Asia/Calcutta' }
            );

            expect(saveTimezone).toHaveBeenCalledWith('token-123', 'atlas', 'Asia/Calcutta');
            expect(result).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.INVALID_TIMEZONE }
            });
            expect(applyEffectiveTimezone).not.toHaveBeenCalled();
            expect(clearSession).not.toHaveBeenCalled();
        });

        it('fails with session_expired when signed out', async () => {
            readSession.mockReturnValue(null);
            const handlers = await register();

            expect(
                await handlers['timezone:set'](
                    {},
                    { organizationSlug: 'atlas', timezone: 'Asia/Tokyo' }
                )
            ).toEqual({ ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } });
        });
    });
});
