import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';

const readSession = vi.fn();
const clearSession = vi.fn();
const readDailyGoal = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/target-hours', () => ({
    readDailyGoal: (...args: unknown[]) => readDailyGoal(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const GOAL = {
    date: '2026-12-12',
    timezone: 'America/Sao_Paulo',
    goalSecondsNumerator: 432000,
    goalSecondsDenominator: 23,
    displayMinutes: 313
};

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTargetHoursHandlers } = await import('@/main/ipc/target-hours');
    const handlers: Record<string, Handler> = {};

    registerTargetHoursHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('target hours IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        readDailyGoal.mockReset();
        readSession.mockReturnValue({ token: 'token-123' });
    });

    it('registers the target-hours:get-daily-goal channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['target-hours:get-daily-goal']).toBeTypeOf('function');
    });

    it.each([
        ['a missing payload', undefined],
        ['a null payload', null],
        ['a non-object payload', 'atlas-labs'],
        ['an array payload', ['atlas-labs']],
        ['a non-string slug', { organizationSlug: 42 }],
        ['an empty slug', { organizationSlug: '' }],
        ['a slug with a path traversal segment', { organizationSlug: '../../api/auth/me' }],
        ['a slug with a slash', { organizationSlug: 'atlas/labs' }],
        ['a slug with uppercase characters', { organizationSlug: 'Atlas-Labs' }],
        ['a slug starting with a hyphen', { organizationSlug: '-atlas' }],
        ['an over-long slug', { organizationSlug: 'a'.repeat(65) }]
    ])('rejects %s without calling the backend', async (_label, payload) => {
        const handlers = await register(createWindow());
        const result = await handlers['target-hours:get-daily-goal']({}, payload);

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
        expect(readDailyGoal).not.toHaveBeenCalled();
    });

    it('does not echo the rejected slug back to the renderer', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['target-hours:get-daily-goal'](
            {},
            { organizationSlug: '../../api/auth/me' }
        );

        expect(JSON.stringify(result)).not.toContain('auth/me');
    });

    it('returns the goal for a valid slug', async () => {
        readDailyGoal.mockResolvedValue({ ok: true, value: GOAL });

        const handlers = await register(createWindow());
        const result = await handlers['target-hours:get-daily-goal'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(readDailyGoal).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({ ok: true, goal: GOAL });
    });

    it('refuses without a stored session and never reaches the backend', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['target-hours:get-daily-goal'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(readDailyGoal).not.toHaveBeenCalled();
    });

    it('clears the session and warns the window when the token has expired', async () => {
        readDailyGoal.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['target-hours:get-daily-goal'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith(
            'auth:on-session-invalidated',
            expect.anything()
        );
    });

    it.each([
        TASKS_ERROR_CODE.FORBIDDEN,
        TASKS_ERROR_CODE.NETWORK_ERROR,
        TASKS_ERROR_CODE.UNKNOWN_ERROR
    ])('passes the %s failure through without clearing the session', async (code) => {
        readDailyGoal.mockResolvedValue({ ok: false, error: { code } });

        const handlers = await register(createWindow());
        const result = await handlers['target-hours:get-daily-goal'](
            {},
            { organizationSlug: 'atlas-labs' }
        );

        expect(result).toEqual({ ok: false, error: { code } });
        expect(clearSession).not.toHaveBeenCalled();
    });
});
