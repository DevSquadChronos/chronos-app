import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '../../src/contracts/organizations';

const readSession = vi.fn();
const clearSession = vi.fn();
const readTimeSummary = vi.fn();

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/time-summary', () => ({
    readTimeSummary: (...args: unknown[]) => readTimeSummary(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const SUMMARY = {
    todaySeconds: 11280,
    weekSeconds: 115920,
    previousWeekSeconds: 107880,
    monthSeconds: 231720,
    previousMonthSeconds: 223680
};

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTimeSummaryHandlers } = await import('../../src/main/ipc/time-summary');
    const handlers: Record<string, Handler> = {};

    registerTimeSummaryHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('time summary IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        readTimeSummary.mockReset();
        readSession.mockReturnValue({ token: 'token-123' });
    });

    it('registers the time-summary:get channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['time-summary:get']).toBeTypeOf('function');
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
        const result = await handlers['time-summary:get']({}, payload);

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
        expect(readTimeSummary).not.toHaveBeenCalled();
    });

    it('does not echo the rejected slug back to the renderer', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['time-summary:get'](
            {},
            { organizationSlug: '../../api/auth/me' }
        );

        expect(JSON.stringify(result)).not.toContain('auth/me');
    });

    it('returns the summary for a valid slug', async () => {
        readTimeSummary.mockResolvedValue({ ok: true, value: SUMMARY });

        const handlers = await register(createWindow());
        const result = await handlers['time-summary:get']({}, { organizationSlug: 'atlas-labs' });

        expect(readTimeSummary).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({ ok: true, summary: SUMMARY });
    });

    it('refuses without a stored session and never reaches the backend', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['time-summary:get']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(readTimeSummary).not.toHaveBeenCalled();
    });

    it('clears the session and warns the window when the token has expired', async () => {
        readTimeSummary.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['time-summary:get']({}, { organizationSlug: 'atlas-labs' });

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
        readTimeSummary.mockResolvedValue({ ok: false, error: { code } });

        const handlers = await register(createWindow());
        const result = await handlers['time-summary:get']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code } });
        expect(clearSession).not.toHaveBeenCalled();
    });
});
