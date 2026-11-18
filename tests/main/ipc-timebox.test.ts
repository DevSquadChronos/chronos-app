import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const isKnownOrganization = vi.fn();
const createTimebox = vi.fn();
const updateTimebox = vi.fn();
const removeTimebox = vi.fn();
const applySavedTimebox = vi.fn();
const applyRemovedTimebox = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args)
}));

vi.mock('@/main/services/live-updates', () => ({ stopLiveConnection: vi.fn() }));

vi.mock('@/main/services/workspace', () => ({
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/timebox/api', () => ({
    createTimebox: (...args: unknown[]) => createTimebox(...args),
    updateTimebox: (...args: unknown[]) => updateTimebox(...args),
    removeTimebox: (...args: unknown[]) => removeTimebox(...args)
}));

vi.mock('@/main/services/timebox', () => ({
    applySavedTimebox: (...args: unknown[]) => applySavedTimebox(...args),
    applyRemovedTimebox: (...args: unknown[]) => applyRemovedTimebox(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const timebox = {
    taskId: 42,
    limitSeconds: 10800,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true,
    warningSent: false,
    limitSent: false
};

const valid = {
    organizationSlug: 'atlas-labs',
    taskId: 42,
    limitSeconds: 10800,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true
};

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

async function register(win = createWindow()) {
    const { registerTimeboxHandlers } = await import('@/main/ipc/timebox');
    const handlers: Record<string, Handler> = {};

    registerTimeboxHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return { handlers, win };
}

describe('timebox IPC', () => {
    beforeEach(() => {
        vi.resetModules();

        for (const mock of [
            readSession,
            clearSession,
            isKnownOrganization,
            createTimebox,
            updateTimebox,
            removeTimebox,
            applySavedTimebox,
            applyRemovedTimebox
        ]) {
            mock.mockReset();
        }

        isKnownOrganization.mockReturnValue(true);
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe.each([
        ['timebox:create', createTimebox],
        ['timebox:update', updateTimebox]
    ])('%s', (channel, service) => {
        it('saves through the service with the session token and applies the result', async () => {
            service.mockResolvedValue({ ok: true, value: timebox });
            const { handlers } = await register();

            await expect(handlers[channel]({}, valid)).resolves.toEqual({ ok: true, timebox });

            expect(service).toHaveBeenCalledWith('token-123', 'atlas-labs', 42, {
                limitSeconds: 10800,
                counts: 'today',
                onLimit: 'notify',
                warnBeforeLimit: true
            });
            expect(applySavedTimebox).toHaveBeenCalledWith('atlas-labs', timebox);
        });

        it.each([
            ['a zero limit', { limitSeconds: 0 }],
            ['a limit under a minute', { limitSeconds: 59 }],
            ['a limit that is not whole minutes', { limitSeconds: 61 }],
            ['a Today limit over 24h', { limitSeconds: 86_460 }],
            ['an All time limit over 1000h', { counts: 'all_time', limitSeconds: 3_600_060 }],
            ['a fractional limit', { limitSeconds: 600.5 }],
            ['a string limit', { limitSeconds: '600' }],
            ['an unknown counts', { counts: 'week' }],
            ['an unknown onLimit', { onLimit: 'beep' }],
            ['a non-boolean warning', { warnBeforeLimit: 'yes' }],
            ['a zero task id', { taskId: 0 }],
            ['a negative task id', { taskId: -1 }],
            ['a fractional task id', { taskId: 1.5 }],
            ['an unsafe task id', { taskId: Number.MAX_SAFE_INTEGER + 1 }],
            ['a bad slug', { organizationSlug: 'Atlas Labs' }],
            ['an extra key', { surprise: true }]
        ])('rejects %s without a request', async (_label, override) => {
            const { handlers } = await register();

            await expect(handlers[channel]({}, { ...valid, ...override })).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(service).not.toHaveBeenCalled();
        });

        it('accepts a 24h Today limit and a 1000h All time limit', async () => {
            service.mockResolvedValue({ ok: true, value: timebox });
            const { handlers } = await register();

            await handlers[channel]({}, { ...valid, limitSeconds: 86_400 });
            await handlers[channel]({}, { ...valid, counts: 'all_time', limitSeconds: 3_600_000 });

            expect(service).toHaveBeenCalledTimes(2);
        });

        it('rejects a missing payload', async () => {
            const { handlers } = await register();

            await expect(handlers[channel]({})).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });

        it('refuses an unknown organization without a request', async () => {
            isKnownOrganization.mockReturnValue(false);
            const { handlers } = await register();

            await expect(handlers[channel]({}, valid)).resolves.toEqual({
                ok: false,
                error: { code: 'forbidden' }
            });
            expect(service).not.toHaveBeenCalled();
        });

        it('answers session_expired without a session', async () => {
            readSession.mockReturnValue(null);
            const { handlers } = await register();

            await expect(handlers[channel]({}, valid)).resolves.toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
        });

        it('passes per-field messages through and applies nothing', async () => {
            const error = { code: 'validation_failed', fields: { limitSeconds: 'Too long.' } };
            service.mockResolvedValue({ ok: false, error });
            const { handlers } = await register();

            await expect(handlers[channel]({}, valid)).resolves.toEqual({ ok: false, error });
            expect(applySavedTimebox).not.toHaveBeenCalled();
        });

        it('never rejects when the service throws', async () => {
            service.mockRejectedValue(new Error('boom'));
            const { handlers } = await register();

            await expect(handlers[channel]({}, valid)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });
    });

    describe('timebox:remove', () => {
        it('removes through the service and applies the removal', async () => {
            removeTimebox.mockResolvedValue({ ok: true, value: 42 });
            const { handlers } = await register();

            await expect(
                handlers['timebox:remove']({}, { organizationSlug: 'atlas-labs', taskId: 42 })
            ).resolves.toEqual({ ok: true, taskId: 42 });

            expect(removeTimebox).toHaveBeenCalledWith('token-123', 'atlas-labs', 42);
            expect(applyRemovedTimebox).toHaveBeenCalledWith('atlas-labs', 42);
        });

        it.each([
            ['a zero task id', { organizationSlug: 'atlas-labs', taskId: 0 }],
            ['an extra key', { organizationSlug: 'atlas-labs', taskId: 42, x: 1 }],
            ['nothing', undefined]
        ])('rejects %s without a request', async (_label, payload) => {
            const { handlers } = await register();

            await expect(handlers['timebox:remove']({}, payload)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(removeTimebox).not.toHaveBeenCalled();
        });

        it('refuses an unknown organization', async () => {
            isKnownOrganization.mockReturnValue(false);
            const { handlers } = await register();

            await expect(
                handlers['timebox:remove']({}, { organizationSlug: 'atlas-labs', taskId: 42 })
            ).resolves.toEqual({ ok: false, error: { code: 'forbidden' } });
        });

        it('applies nothing when the removal fails', async () => {
            removeTimebox.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
            const { handlers } = await register();

            await expect(
                handlers['timebox:remove']({}, { organizationSlug: 'atlas-labs', taskId: 42 })
            ).resolves.toEqual({ ok: false, error: { code: 'network_error' } });
            expect(applyRemovedTimebox).not.toHaveBeenCalled();
        });
    });
});
