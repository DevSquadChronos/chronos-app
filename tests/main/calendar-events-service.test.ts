import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCalendarWindow } from '@/helpers/periods';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

function apiEvent(id: string, overrides: Record<string, unknown> = {}) {
    return {
        id,
        name: `Event ${id}`,
        starts_at: '2026-11-06T15:30:00+00:00',
        ends_at: '2026-11-06T16:30:00+00:00',
        all_day: false,
        ...overrides
    };
}

async function loadService() {
    return import('@/main/services/calendar-events');
}

describe('calendar events service', () => {
    beforeEach(() => {
        vi.resetModules();
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('listCalendarEvents', () => {
        it('reads the events for the local today and tomorrow with the bearer token', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date(2026, 10, 6, 14, 0));
            fetchMock.mockResolvedValue(jsonResponse({ connected: true, events: [] }));
            const { listCalendarEvents } = await loadService();

            await listCalendarEvents('token-123');

            const [url, init] = fetchMock.mock.calls[0];
            const parsed = new URL(url);
            const { from, to } = buildCalendarWindow(new Date(2026, 10, 6, 14, 0));
            expect(parsed.pathname).toBe('/api/calendar/events');
            expect(parsed.searchParams.get('from')).toBe(from);
            expect(parsed.searchParams.get('to')).toBe(to);
            expect(init.method).toBe('GET');
            expect(init.headers.Authorization).toBe('Bearer token-123');
        });

        it('maps timed events and leaves out the account', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    connected: true,
                    account: 'ana@example.com',
                    events: [apiEvent('a1'), apiEvent('b2', { name: '(No title)' })]
                })
            );
            const { listCalendarEvents } = await loadService();

            const result = await listCalendarEvents('token-123');

            expect(result).toEqual({
                ok: true,
                value: {
                    connected: true,
                    events: [
                        {
                            id: 'a1',
                            name: 'Event a1',
                            startsAt: '2026-11-06T15:30:00+00:00',
                            endsAt: '2026-11-06T16:30:00+00:00'
                        },
                        {
                            id: 'b2',
                            name: '(No title)',
                            startsAt: '2026-11-06T15:30:00+00:00',
                            endsAt: '2026-11-06T16:30:00+00:00'
                        }
                    ]
                }
            });
            expect(JSON.stringify(result)).not.toContain('ana@example.com');
        });

        it('drops all-day and unparsable events, keeping the rest in order', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    connected: true,
                    events: [
                        apiEvent('keep1'),
                        apiEvent('allday', { all_day: true }),
                        apiEvent('bad/id'),
                        apiEvent('noname', { name: '' }),
                        apiEvent('nostart', { starts_at: 'soon' }),
                        apiEvent('backwards', { ends_at: '2026-11-06T15:00:00+00:00' }),
                        null,
                        apiEvent('keep2')
                    ]
                })
            );
            const { listCalendarEvents } = await loadService();

            const result = await listCalendarEvents('token-123');

            expect(result.ok && result.value.events.map((event) => event.id)).toEqual([
                'keep1',
                'keep2'
            ]);
        });

        it('reports a calendar that is not connected with no events', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({ connected: false, account: null, events: [apiEvent('a1')] })
            );
            const { listCalendarEvents } = await loadService();

            await expect(listCalendarEvents('token-123')).resolves.toEqual({
                ok: true,
                value: { connected: false, events: [] }
            });
        });

        it.each([
            ['a network failure', 'network_error', () => Promise.reject(new Error('offline'))],
            ['a 503', 'network_error', () => Promise.resolve(jsonResponse({}, 503))],
            ['a 401', 'session_expired', () => Promise.resolve(jsonResponse({}, 401))],
            ['a 422', 'unknown_error', () => Promise.resolve(jsonResponse({}, 422))],
            ['a 429', 'unknown_error', () => Promise.resolve(jsonResponse({}, 429))],
            ['a body without connected', 'unknown_error', () => Promise.resolve(jsonResponse({}))]
        ])('maps %s to %s', async (_label, code, respond) => {
            fetchMock.mockImplementation(respond);
            const { listCalendarEvents } = await loadService();

            await expect(listCalendarEvents('token-123')).resolves.toEqual({
                ok: false,
                error: { code }
            });
        });

        it('logs the failure code only', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 503));
            const { listCalendarEvents } = await loadService();

            await listCalendarEvents('token-123');

            expect(console.error).toHaveBeenCalledWith(
                '[calendar]',
                'list failed',
                'network_error'
            );
        });
    });

    describe('known calendar event ids', () => {
        it('knows the ids of the last successful list only', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse({ connected: true, events: [apiEvent('a1'), apiEvent('b2')] })
            );
            fetchMock.mockResolvedValueOnce(
                jsonResponse({ connected: true, events: [apiEvent('c3')] })
            );
            const { listCalendarEvents, isKnownCalendarEvent } = await loadService();

            expect(isKnownCalendarEvent('a1')).toBe(false);

            await listCalendarEvents('token-123');
            expect(isKnownCalendarEvent('a1')).toBe(true);
            expect(isKnownCalendarEvent('b2')).toBe(true);

            await listCalendarEvents('token-123');
            expect(isKnownCalendarEvent('a1')).toBe(false);
            expect(isKnownCalendarEvent('c3')).toBe(true);
        });

        it('does not know dropped all-day events', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({ connected: true, events: [apiEvent('allday', { all_day: true })] })
            );
            const { listCalendarEvents, isKnownCalendarEvent } = await loadService();

            await listCalendarEvents('token-123');

            expect(isKnownCalendarEvent('allday')).toBe(false);
        });

        it('keeps the ids when a later list fails', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse({ connected: true, events: [apiEvent('a1')] })
            );
            fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));
            const { listCalendarEvents, isKnownCalendarEvent } = await loadService();

            await listCalendarEvents('token-123');
            await listCalendarEvents('token-123');

            expect(isKnownCalendarEvent('a1')).toBe(true);
        });

        it('forgets the ids when the calendar is no longer connected', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse({ connected: true, events: [apiEvent('a1')] })
            );
            fetchMock.mockResolvedValueOnce(jsonResponse({ connected: false, events: [] }));
            const { listCalendarEvents, isKnownCalendarEvent } = await loadService();

            await listCalendarEvents('token-123');
            await listCalendarEvents('token-123');

            expect(isKnownCalendarEvent('a1')).toBe(false);
        });

        it('forgets the ids on demand', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({ connected: true, events: [apiEvent('a1')] })
            );
            const { listCalendarEvents, isKnownCalendarEvent, forgetKnownCalendarEvents } =
                await loadService();

            await listCalendarEvents('token-123');
            forgetKnownCalendarEvents();

            expect(isKnownCalendarEvent('a1')).toBe(false);
        });
    });

    describe('createEventTask', () => {
        const TASK = {
            id: 812,
            title: 'Daily standup',
            jira_key: null,
            project: { id: 57, name: 'Google Calendar' },
            tracked_seconds_today: 0,
            requested_by: null,
            pinned_today: false,
            calendar_event_id: '7kq0abc_20261106T123000Z',
            tracked_seconds_all_time: 0,
            timebox: null
        };

        it('asks Chronos for the task of the event in the organization', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ task: TASK }, 201));
            const { createEventTask } = await loadService();

            const result = await createEventTask(
                'token-123',
                'atlas-labs',
                '7kq0abc_20261106T123000Z'
            );

            const [url, init] = fetchMock.mock.calls[0];
            expect(new URL(url).pathname).toBe(
                '/api/organizations/atlas-labs/calendar/events/7kq0abc_20261106T123000Z/task'
            );
            expect(init.method).toBe('POST');
            expect(init.body).toBeUndefined();
            expect(init.headers.Authorization).toBe('Bearer token-123');
            expect(init.headers['X-Signature']).toBeUndefined();
            expect(result).toEqual({
                ok: true,
                value: {
                    id: 812,
                    title: 'Daily standup',
                    jiraKey: null,
                    project: { id: 57, name: 'Google Calendar' },
                    trackedSecondsToday: 0,
                    lastTrackedAt: null,
                    requestedBy: null,
                    pinnedToday: false,
                    calendarEventId: '7kq0abc_20261106T123000Z',
                    trackedSecondsAllTime: 0,
                    timebox: null
                }
            });
        });

        it('accepts a task Chronos already had for the event', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ task: TASK }, 200));
            const { createEventTask } = await loadService();

            const result = await createEventTask('token-123', 'atlas-labs', 'a1');

            expect(result.ok && result.value.id).toBe(812);
        });

        it.each([
            ['a 401', 'session_expired', () => Promise.resolve(jsonResponse({}, 401))],
            ['a 403', 'forbidden', () => Promise.resolve(jsonResponse({}, 403))],
            ['a 404', 'not_found', () => Promise.resolve(jsonResponse({}, 404))],
            ['a 409', 'not_connected', () => Promise.resolve(jsonResponse({}, 409))],
            ['a 429', 'unknown_error', () => Promise.resolve(jsonResponse({}, 429))],
            ['a 503', 'network_error', () => Promise.resolve(jsonResponse({}, 503))],
            ['a network failure', 'network_error', () => Promise.reject(new Error('offline'))],
            ['no task', 'unknown_error', () => Promise.resolve(jsonResponse({}, 201))],
            [
                'a malformed task',
                'unknown_error',
                () => Promise.resolve(jsonResponse({ task: { id: 'x' } }, 201))
            ]
        ])('maps %s to %s', async (_label, code, respond) => {
            fetchMock.mockImplementation(respond);
            const { createEventTask } = await loadService();

            await expect(createEventTask('token-123', 'atlas-labs', 'a1')).resolves.toEqual({
                ok: false,
                error: { code }
            });
        });
    });
});
