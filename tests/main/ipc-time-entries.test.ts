import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '../../src/contracts/organizations';

const readSession = vi.fn();
const clearSession = vi.fn();
const readTimeEntries = vi.fn();

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('../../src/main/services/time-entries', () => ({
    readTimeEntries: (...args: unknown[]) => readTimeEntries(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const ENTRIES = [
    {
        id: 4821,
        startedAt: '2026-09-22T10:54:00.000Z',
        endedAt: '2026-09-22T10:58:00.000Z',
        trackedSeconds: 180,
        project: { id: 12, name: '[sparta] Claude Design' },
        task: { id: 907, title: 'New hours section' }
    }
];

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerTimeEntriesHandlers } = await import('../../src/main/ipc/time-entries');
    const handlers: Record<string, Handler> = {};

    registerTimeEntriesHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

describe('time entries IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        readTimeEntries.mockReset();
        readSession.mockReturnValue({ token: 'token-123' });
    });

    it('registers the time-entries:list channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['time-entries:list']).toBeTypeOf('function');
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
        const result = await handlers['time-entries:list']({}, payload);

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
        expect(readTimeEntries).not.toHaveBeenCalled();
    });

    it('does not echo the rejected slug back to the renderer', async () => {
        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list'](
            {},
            { organizationSlug: '../../api/auth/me' }
        );

        expect(JSON.stringify(result)).not.toContain('auth/me');
    });

    it('returns the entries for a valid slug', async () => {
        readTimeEntries.mockResolvedValue({ ok: true, value: ENTRIES });

        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(readTimeEntries).toHaveBeenCalledWith('token-123', 'atlas-labs');
        expect(result).toEqual({ ok: true, entries: ENTRIES });
    });

    it('refuses without a stored session and never reaches the backend', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
        expect(readTimeEntries).not.toHaveBeenCalled();
    });

    it('clears the session and warns the window when the token has expired', async () => {
        readTimeEntries.mockResolvedValue({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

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
        readTimeEntries.mockResolvedValue({ ok: false, error: { code } });

        const handlers = await register(createWindow());
        const result = await handlers['time-entries:list']({}, { organizationSlug: 'atlas-labs' });

        expect(result).toEqual({ ok: false, error: { code } });
        expect(clearSession).not.toHaveBeenCalled();
    });
});
