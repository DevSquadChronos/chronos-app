import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listOrganizations = vi.fn();
const isKnownOrganization = vi.fn();
const setActiveOrganization = vi.fn();
const refreshAndReconcileMonitoring = vi.fn();
const refreshEffectiveTimezone = vi.fn();
const maybeReportDevice = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizations: (...args: unknown[]) => listOrganizations(...args),
    listOrganizationTasks: vi.fn(),
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/monitoring', () => ({
    refreshAndReconcileMonitoring: (...args: unknown[]) => refreshAndReconcileMonitoring(...args)
}));

vi.mock('@/main/ipc/timezone', () => ({
    refreshEffectiveTimezone: (...args: unknown[]) => refreshEffectiveTimezone(...args)
}));

vi.mock('@/main/services/device/reporter', () => ({
    maybeReportDevice: (...args: unknown[]) => maybeReportDevice(...args)
}));

vi.mock('@/main/services/active-organization', () => ({
    setActiveOrganizationSlug: (...args: unknown[]) => setActiveOrganization(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createIpc() {
    const handlers: Record<string, Handler> = {};

    return {
        handlers,
        ipc: {
            handle: (channel: string, handler: Handler) => {
                handlers[channel] = handler;
            }
        }
    };
}

function createWindow() {
    return {
        isDestroyed: () => false,
        webContents: { send: vi.fn() }
    };
}

async function register(win: ReturnType<typeof createWindow> | null) {
    const { registerOrganizationHandlers } = await import('@/main/ipc/organizations');
    const { handlers, ipc } = createIpc();

    registerOrganizationHandlers(ipc as never, () => win as never);

    return handlers;
}

describe('organizations IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset();
        clearSession.mockReset();
        listOrganizations.mockReset();
        isKnownOrganization.mockReset();
        setActiveOrganization.mockReset();
        refreshAndReconcileMonitoring.mockReset().mockResolvedValue(undefined);
        maybeReportDevice.mockReset().mockResolvedValue(undefined);
        refreshEffectiveTimezone.mockReset().mockResolvedValue(undefined);
    });

    it('registers the organizations:list channel', async () => {
        const handlers = await register(createWindow());

        expect(handlers['organizations:list']).toBeTypeOf('function');
    });

    it('returns session_expired without calling the backend when no session is stored', async () => {
        readSession.mockReturnValue(null);

        const handlers = await register(createWindow());
        const result = await handlers['organizations:list']({});

        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
        expect(listOrganizations).not.toHaveBeenCalled();
    });

    it('returns the organizations on success', async () => {
        readSession.mockReturnValue({ token: 'token-123' });
        listOrganizations.mockResolvedValue({
            ok: true,
            value: [
                { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: true }
            ]
        });

        const handlers = await register(createWindow());
        const result = await handlers['organizations:list']({});

        expect(listOrganizations).toHaveBeenCalledWith('token-123');
        expect(result).toEqual({
            ok: true,
            organizations: [
                { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member', isCurrent: true }
            ]
        });
    });

    it('clears the session and notifies the window when the backend rejects the token', async () => {
        readSession.mockReturnValue({ token: 'expired' });
        listOrganizations.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['organizations:list']({});

        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
            reason: 'session_expired'
        });
        expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
    });

    it('passes other failures through without clearing the session', async () => {
        readSession.mockReturnValue({ token: 'token-123' });
        listOrganizations.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

        const win = createWindow();
        const handlers = await register(win);
        const result = await handlers['organizations:list']({});

        expect(clearSession).not.toHaveBeenCalled();
        expect(win.webContents.send).not.toHaveBeenCalled();
        expect(result).toEqual({ ok: false, error: { code: 'network_error' } });
    });

    describe('organizations:set-active', () => {
        it('stores a known organization, then refreshes the monitoring settings and reconciles', async () => {
            readSession.mockReturnValue({ token: 'token-123' });
            isKnownOrganization.mockReturnValue(true);

            const handlers = await register(createWindow());
            const result = await handlers['organizations:set-active'](
                {},
                {
                    organizationSlug: 'atlas-labs'
                }
            );

            expect(result).toEqual({ ok: true });
            expect(isKnownOrganization).toHaveBeenCalledWith('atlas-labs');
            expect(setActiveOrganization).toHaveBeenCalledWith('atlas-labs');
            expect(refreshAndReconcileMonitoring).toHaveBeenCalled();
        });

        it('reports the device to the organization it activates', async () => {
            readSession.mockReturnValue({ token: 'token-123' });
            isKnownOrganization.mockReturnValue(true);

            const handlers = await register(createWindow());

            await handlers['organizations:set-active']({}, { organizationSlug: 'atlas-labs' });

            expect(maybeReportDevice).toHaveBeenCalledWith({ force: true });
        });

        it('logs an unexpected device report error instead of leaving it unhandled', async () => {
            readSession.mockReturnValue({ token: 'token-123' });
            isKnownOrganization.mockReturnValue(true);
            const error = new Error('boom');
            maybeReportDevice.mockRejectedValueOnce(error);
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

            const handlers = await register(createWindow());

            await expect(
                handlers['organizations:set-active']({}, { organizationSlug: 'atlas-labs' })
            ).resolves.toEqual({ ok: true });
            await vi.waitFor(() =>
                expect(consoleError).toHaveBeenCalledWith('[device] report failed', error)
            );

            consoleError.mockRestore();
        });

        it('loads the member timezone for the organization it activates', async () => {
            readSession.mockReturnValue({ token: 'token-123' });
            isKnownOrganization.mockReturnValue(true);
            const win = createWindow();

            const handlers = await register(win);

            await handlers['organizations:set-active']({}, { organizationSlug: 'atlas-labs' });

            expect(refreshEffectiveTimezone).toHaveBeenCalledWith(
                expect.any(Function),
                'atlas-labs'
            );
        });

        it('does not load a timezone when no organization is active', async () => {
            readSession.mockReturnValue({ token: 'token-123' });

            const handlers = await register(createWindow());

            await handlers['organizations:set-active']({}, { organizationSlug: null });

            expect(refreshEffectiveTimezone).not.toHaveBeenCalled();
        });

        it('clears the active organization on null', async () => {
            readSession.mockReturnValue({ token: 'token-123' });

            const handlers = await register(createWindow());
            const result = await handlers['organizations:set-active'](
                {},
                {
                    organizationSlug: null
                }
            );

            expect(result).toEqual({ ok: true });
            expect(setActiveOrganization).toHaveBeenCalledWith(null);
        });

        it('rejects an organization that was not listed for the session', async () => {
            readSession.mockReturnValue({ token: 'token-123' });
            isKnownOrganization.mockReturnValue(false);

            const handlers = await register(createWindow());
            const result = await handlers['organizations:set-active'](
                {},
                {
                    organizationSlug: 'someone-else'
                }
            );

            expect(result).toEqual({ ok: false, error: { code: 'invalid_organization' } });
            expect(setActiveOrganization).not.toHaveBeenCalled();
        });

        it.each([undefined, {}, { organizationSlug: 42 }, { organizationSlug: '' }])(
            'rejects a malformed payload %j',
            async (payload) => {
                readSession.mockReturnValue({ token: 'token-123' });

                const handlers = await register(createWindow());
                const result = await handlers['organizations:set-active']({}, payload);

                expect(result).toEqual({ ok: false, error: { code: 'invalid_organization' } });
                expect(setActiveOrganization).not.toHaveBeenCalled();
            }
        );

        it('refuses without a session', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());
            const result = await handlers['organizations:set-active'](
                {},
                {
                    organizationSlug: 'atlas-labs'
                }
            );

            expect(result).toEqual({ ok: false, error: { code: 'session_expired' } });
            expect(setActiveOrganization).not.toHaveBeenCalled();
        });
    });
});
