import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const listCalendarEvents = vi.fn();
const isKnownOrganization = vi.fn();
const isKnownCalendarEvent = vi.fn();
const createEventTask = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: (...args: unknown[]) => clearSession(...args),
    writeSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    isKnownOrganization: (...args: unknown[]) => isKnownOrganization(...args)
}));

vi.mock('@/main/services/calendar-events', () => ({
    listCalendarEvents: (...args: unknown[]) => listCalendarEvents(...args),
    isKnownCalendarEvent: (...args: unknown[]) => isKnownCalendarEvent(...args),
    createEventTask: (...args: unknown[]) => createEventTask(...args)
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

async function register(win: ReturnType<typeof createWindow>) {
    const { registerCalendarHandlers } = await import('@/main/ipc/calendar');
    const handlers: Record<string, Handler> = {};

    registerCalendarHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return handlers;
}

const EVENT = {
    id: 'a1',
    name: 'Sprint planning',
    startsAt: '2026-11-06T15:30:00+00:00',
    endsAt: '2026-11-06T16:30:00+00:00'
};

describe('calendar IPC (DTT-178)', () => {
    beforeEach(() => {
        vi.resetModules();
        readSession.mockReset().mockReturnValue({ token: 'token-123', userId: 'member-1' });
        clearSession.mockReset();
        listCalendarEvents.mockReset();
        isKnownOrganization.mockReset().mockReturnValue(true);
        isKnownCalendarEvent.mockReset().mockReturnValue(true);
        createEventTask.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('calendar:list-events', () => {
        it('lists the events with the stored token, ignoring any payload', async () => {
            listCalendarEvents.mockResolvedValue({
                ok: true,
                value: { connected: true, events: [EVENT] }
            });

            const handlers = await register(createWindow());
            const result = await handlers['calendar:list-events']({}, { from: 'x' });

            expect(listCalendarEvents).toHaveBeenCalledWith('token-123');
            expect(result).toEqual({ ok: true, connected: true, events: [EVENT] });
        });

        it('reports a calendar that is not connected', async () => {
            listCalendarEvents.mockResolvedValue({
                ok: true,
                value: { connected: false, events: [] }
            });

            const handlers = await register(createWindow());

            await expect(handlers['calendar:list-events']({})).resolves.toEqual({
                ok: true,
                connected: false,
                events: []
            });
        });

        it('returns the error code of a failed list', async () => {
            listCalendarEvents.mockResolvedValue({ ok: false, error: { code: 'network_error' } });

            const handlers = await register(createWindow());

            await expect(handlers['calendar:list-events']({})).resolves.toEqual({
                ok: false,
                error: { code: 'network_error' }
            });
        });

        it('returns session_expired without calling the service when no session is stored', async () => {
            readSession.mockReturnValue(null);

            const handlers = await register(createWindow());

            await expect(handlers['calendar:list-events']({})).resolves.toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
            expect(listCalendarEvents).not.toHaveBeenCalled();
        });

        it('clears the session when the backend rejects the token', async () => {
            listCalendarEvents.mockResolvedValue({ ok: false, error: { code: 'session_expired' } });

            const win = createWindow();
            const handlers = await register(win);
            await handlers['calendar:list-events']({});

            expect(clearSession).toHaveBeenCalledTimes(1);
            expect(win.webContents.send).toHaveBeenCalledWith('auth:on-session-invalidated', {
                reason: 'session_expired'
            });
        });

        it('resolves to unknown_error instead of rejecting when the service throws', async () => {
            listCalendarEvents.mockRejectedValue(new Error('boom'));

            const handlers = await register(createWindow());

            await expect(handlers['calendar:list-events']({})).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });
    });

    describe('calendar:create-event-task', () => {
        const TASK = {
            id: 812,
            title: 'Daily standup',
            jiraKey: null,
            project: { id: 57, name: 'Google Calendar' },
            trackedSecondsToday: 0,
            lastTrackedAt: null,
            requestedBy: null,
            pinnedToday: false,
            calendarEventId: 'a1'
        };
        const PAYLOAD = { organizationSlug: 'atlas-labs', eventId: 'a1' };

        it('returns the task of a known event in a known organization', async () => {
            createEventTask.mockResolvedValue({ ok: true, value: TASK });

            const handlers = await register(createWindow());
            const result = await handlers['calendar:create-event-task']({}, PAYLOAD);

            expect(isKnownOrganization).toHaveBeenCalledWith('atlas-labs');
            expect(isKnownCalendarEvent).toHaveBeenCalledWith('a1');
            expect(createEventTask).toHaveBeenCalledWith('token-123', 'atlas-labs', 'a1');
            expect(result).toEqual({ ok: true, task: TASK });
        });

        it.each([
            ['a missing payload', undefined],
            ['a bad slug', { organizationSlug: '../x', eventId: 'a1' }],
            ['a bad event id', { organizationSlug: 'atlas-labs', eventId: '../a1' }],
            ['an empty event id', { organizationSlug: 'atlas-labs', eventId: '' }],
            ['an extra key', { ...PAYLOAD, title: 'Anything' }]
        ])('rejects %s without calling Chronos', async (_label, payload) => {
            const handlers = await register(createWindow());
            const result = await handlers['calendar:create-event-task']({}, payload);

            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
            expect(createEventTask).not.toHaveBeenCalled();
        });

        it('rejects an organization the member is not known to belong to', async () => {
            isKnownOrganization.mockReturnValue(false);

            const handlers = await register(createWindow());
            const result = await handlers['calendar:create-event-task']({}, PAYLOAD);

            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
            expect(createEventTask).not.toHaveBeenCalled();
        });

        it('rejects an event the last list did not serve', async () => {
            isKnownCalendarEvent.mockReturnValue(false);

            const handlers = await register(createWindow());
            const result = await handlers['calendar:create-event-task']({}, PAYLOAD);

            expect(result).toEqual({ ok: false, error: { code: 'forbidden' } });
            expect(createEventTask).not.toHaveBeenCalled();
        });

        it('returns the error code Chronos answered with', async () => {
            createEventTask.mockResolvedValue({ ok: false, error: { code: 'not_connected' } });

            const handlers = await register(createWindow());

            await expect(handlers['calendar:create-event-task']({}, PAYLOAD)).resolves.toEqual({
                ok: false,
                error: { code: 'not_connected' }
            });
        });

        it('resolves to unknown_error instead of rejecting when the service throws', async () => {
            createEventTask.mockRejectedValue(new Error('boom'));

            const handlers = await register(createWindow());

            await expect(handlers['calendar:create-event-task']({}, PAYLOAD)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(console.error).toHaveBeenCalledWith(
                '[calendar:create-event-task]',
                'failed',
                expect.any(Error)
            );
        });
    });
});
