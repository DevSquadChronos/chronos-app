import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTimeboxCache, getCachedTimebox } from '@/main/services/timebox/cache';
import {
    forgetKnownOrganizations,
    isKnownOrganization,
    listOrganizationTasks,
    listOrganizations
} from '@/main/services/workspace';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

describe('workspace service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('listOrganizations', () => {
        it('maps the backend payload and normalizes is_current', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        {
                            id: 12,
                            slug: 'atlas-labs',
                            name: 'Atlas Labs',
                            role: 'member',
                            is_current: true
                        },
                        { id: 13, slug: 'orbit-works', name: 'OrbitWorks', role: 'admin' }
                    ]
                })
            );

            const result = await listOrganizations('token-123');

            expect(result).toEqual({
                ok: true,
                value: [
                    {
                        id: 12,
                        slug: 'atlas-labs',
                        name: 'Atlas Labs',
                        role: 'member',
                        isCurrent: true
                    },
                    {
                        id: 13,
                        slug: 'orbit-works',
                        name: 'OrbitWorks',
                        role: 'admin',
                        isCurrent: false
                    }
                ]
            });
        });

        it('drops malformed entries instead of forwarding them', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' },
                        { id: 0, slug: 'zero-id', name: 'Zero' },
                        { id: 14, slug: '', name: 'No slug' },
                        { id: 15, slug: 'no-name', name: '' },
                        null,
                        'not-an-object'
                    ]
                })
            );

            const result = await listOrganizations('token-123');

            expect(result.ok).toBe(true);
            expect(result.ok && result.value).toHaveLength(1);
            expect(result.ok && result.value[0].slug).toBe('atlas-labs');
        });

        it('falls back to a blank role and a false isCurrent when the backend sends neither', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 42, is_current: 1 }
                    ]
                })
            );

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: true,
                value: [
                    { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: '', isCurrent: false }
                ]
            });
        });

        it('returns session_expired on 401', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 401));

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
        });

        it('returns network_error when the request throws', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: false,
                error: { code: 'network_error' }
            });
        });

        it('returns unknown_error for a status outside the mapped ones', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 500));

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });
    });

    describe('known organizations', () => {
        beforeEach(() => forgetKnownOrganizations());

        it('knows only the organizations of the last successful listing', async () => {
            expect(isKnownOrganization('atlas-labs')).toBe(false);

            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' }
                    ]
                })
            );
            await listOrganizations('token-123');

            expect(isKnownOrganization('atlas-labs')).toBe(true);
            expect(isKnownOrganization('orbit-works')).toBe(false);
        });

        it('keeps the previous list when a later listing fails', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' }
                    ]
                })
            );
            await listOrganizations('token-123');

            fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
            await listOrganizations('token-123');

            expect(isKnownOrganization('atlas-labs')).toBe(true);
        });

        it('forgets every organization once forgotten', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' }
                    ]
                })
            );
            await listOrganizations('token-123');

            forgetKnownOrganizations();

            expect(isKnownOrganization('atlas-labs')).toBe(false);
        });
    });

    describe('listOrganizationTasks', () => {
        it('requests the organization scoped path with an encoded slug', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ tasks: [] }));

            await listOrganizationTasks('token-123', 'atlas-labs');

            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/organizations\/atlas-labs\/tasks\?/);
            expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
        });

        it('asks for the window covering the machine own calendar day', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-09-09T18:30:00.000Z'));

            fetchMock.mockResolvedValue(jsonResponse({ tasks: [] }));

            await listOrganizationTasks('token-123', 'atlas-labs');

            const url = new URL(fetchMock.mock.calls[0][0] as string);
            const from = new Date(url.searchParams.get('from') as string);
            const to = new Date(url.searchParams.get('to') as string);

            const midnight = new Date();
            midnight.setHours(0, 0, 0, 0);
            const nextMidnight = new Date(midnight);
            nextMidnight.setDate(nextMidnight.getDate() + 1);

            expect(from.toISOString()).toBe(midnight.toISOString());
            expect(to.toISOString()).toBe(nextMidnight.toISOString());
            expect(to.getTime() - from.getTime()).toBe(86_400_000);

            vi.useRealTimers();
        });

        it('maps the tracked seconds of the day onto the task', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Offline sync',
                            project: { id: 7, name: 'Mobile App' },
                            tracked_seconds_today: 8_013
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result).toEqual({
                ok: true,
                value: [
                    {
                        id: 501,
                        title: 'Offline sync',
                        project: { id: 7, name: 'Mobile App' },
                        trackedSecondsToday: 8_013,
                        jiraKey: null,
                        lastTrackedAt: null,
                        requestedBy: null,
                        pinnedToday: false,
                        calendarEventId: null,
                        trackedSecondsAllTime: 0,
                        timebox: null
                    }
                ]
            });
        });

        it.each([
            ['missing', undefined],
            ['null', null],
            ['negative', -5],
            ['fractional', 12.5],
            ['a string', '46'],
            ['not a number', Number.NaN]
        ])('falls back to zero for a %s total without dropping the task', async (_l, total) => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Offline sync',
                            project: { id: 7, name: 'Mobile App' },
                            tracked_seconds_today: total
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value).toHaveLength(1);
            expect(result.ok && result.value[0].trackedSecondsToday).toBe(0);
        });

        it.each([
            [true, true],
            [false, false]
        ])('maps pinned_today %s onto pinnedToday', async (pinned, expected) => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Offline sync',
                            project: { id: 7, name: 'Mobile App' },
                            pinned_today: pinned
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value[0].pinnedToday).toBe(expected);
        });

        it.each([
            ['missing', undefined],
            ['null', null],
            ['a string', 'true'],
            ['a number', 1]
        ])(
            'falls back to not pinned for a %s pinned_today without dropping the task',
            async (_l, pinned) => {
                fetchMock.mockResolvedValue(
                    jsonResponse({
                        tasks: [
                            {
                                id: 501,
                                title: 'Offline sync',
                                project: { id: 7, name: 'Mobile App' },
                                pinned_today: pinned
                            }
                        ]
                    })
                );

                const result = await listOrganizationTasks('token-123', 'atlas-labs');

                expect(result.ok && result.value).toHaveLength(1);
                expect(result.ok && result.value[0].pinnedToday).toBe(false);
            }
        );

        it('maps tasks with their project', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result).toEqual({
                ok: true,
                value: [
                    {
                        id: 501,
                        title: 'Offline sync',
                        project: { id: 7, name: 'Mobile App' },
                        trackedSecondsToday: 0,
                        jiraKey: null,
                        lastTrackedAt: null,
                        requestedBy: null,
                        pinnedToday: false,
                        calendarEventId: null,
                        trackedSecondsAllTime: 0,
                        timebox: null
                    }
                ]
            });
        });

        it('maps the calendar event a task was created from', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 812,
                            title: 'Daily standup',
                            project: { id: 57, name: 'Google Calendar' },
                            calendar_event_id: '7kq0abc_20261106T123000Z'
                        },
                        {
                            id: 813,
                            title: 'Bad id',
                            project: { id: 57, name: 'Google Calendar' },
                            calendar_event_id: 42
                        },
                        {
                            id: 814,
                            title: 'Empty id',
                            project: { id: 7, name: 'Mobile App' },
                            calendar_event_id: ''
                        },
                        { id: 815, title: 'Normal task', project: { id: 7, name: 'Mobile App' } }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value.map((task) => task.calendarEventId)).toEqual([
                '7kq0abc_20261106T123000Z',
                null,
                null,
                null
            ]);
        });

        it('maps the jira key of a task that came from jira', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Login screen',
                            jira_key: 'MOB-1',
                            project: { id: 7, name: 'Mobile App' }
                        },
                        {
                            id: 502,
                            title: 'Offline sync',
                            jira_key: 42,
                            project: { id: 7, name: 'Mobile App' }
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value.map((task) => task.jiraKey)).toEqual(['MOB-1', null]);
        });

        it('maps the member who requested the task', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Offline sync',
                            project: { id: 7, name: 'Mobile App' },
                            requested_by: { id: 9, name: 'Tracy Black', avatar: 'https://a/t.png' }
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value[0].requestedBy).toEqual({
                id: 9,
                name: 'Tracy Black',
                avatar: 'https://a/t.png'
            });
        });

        it('keeps the task when the requester is malformed, without one', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        {
                            id: 501,
                            title: 'Offline sync',
                            project: { id: 7, name: 'Mobile App' },
                            requested_by: { id: 'nine', name: '' }
                        }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value[0].requestedBy).toBeNull();
        });

        it('drops tasks with a missing or malformed project', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    tasks: [
                        { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
                        { id: 502, title: 'No project' },
                        { id: 503, title: 'Bad project', project: { id: 0, name: '' } },
                        { id: 504, title: '', project: { id: 7, name: 'Mobile App' } }
                    ]
                })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value).toHaveLength(1);
            expect(result.ok && result.value[0].id).toBe(501);
        });

        it('returns forbidden on 403', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 403));

            await expect(listOrganizationTasks('token-123', 'atlas-labs')).resolves.toEqual({
                ok: false,
                error: { code: 'forbidden' }
            });
        });

        it('treats a 404 as forbidden, since the backend hides organizations the member cannot see', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 404));

            await expect(listOrganizationTasks('token-123', 'not-mine')).resolves.toEqual({
                ok: false,
                error: { code: 'forbidden' }
            });
        });

        it('returns an empty list when the member is on no project with tasks', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ tasks: [] }));

            await expect(listOrganizationTasks('token-123', 'atlas-labs')).resolves.toEqual({
                ok: true,
                value: []
            });
        });
    });

    describe('a body that is not the envelope the backend promises', () => {
        it.each([
            ['null', null],
            ['a bare list', [{ id: 501, title: 'Offline sync' }]],
            ['a string', 'atlas-labs'],
            ['an object without the key', { data: [] }],
            ['the key holding something else', { tasks: 'none' }]
        ])('answers an empty task list for %s instead of throwing', async (_label, body) => {
            fetchMock.mockResolvedValue(jsonResponse(body));

            await expect(listOrganizationTasks('token-123', 'atlas-labs')).resolves.toEqual({
                ok: true,
                value: []
            });
        });

        it.each([
            ['null', null],
            ['a bare list', [{ id: 12, slug: 'atlas-labs', name: 'Atlas Labs' }]],
            ['an object without the key', { data: [] }]
        ])(
            'answers an empty organization list for %s instead of throwing',
            async (_label, body) => {
                fetchMock.mockResolvedValue(jsonResponse(body));

                await expect(listOrganizations('token-123')).resolves.toEqual({
                    ok: true,
                    value: []
                });
            }
        );
    });
    describe('timeboxes on the task list', () => {
        const task = {
            id: 812,
            title: 'Design system audit',
            project: { id: 4, name: 'Website' },
            tracked_seconds_today: 6360,
            tracked_seconds_all_time: 41220
        };

        const timebox = {
            task_id: 812,
            limit_seconds: 10800,
            counts: 'today',
            on_limit: 'notify_and_pause',
            pauses_timer: true,
            warn_before_limit: true,
            warning_sent: false,
            limit_sent: true,
            tracked_seconds: 6360,
            remaining_seconds: 4440
        };

        beforeEach(() => clearTimeboxCache());

        it('maps the timebox to camelCase and leaves out the server countdown', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ tasks: [{ ...task, timebox }] }));

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value[0]).toMatchObject({
                trackedSecondsAllTime: 41220,
                timebox: {
                    taskId: 812,
                    limitSeconds: 10800,
                    counts: 'today',
                    onLimit: 'notify_and_pause',
                    warnBeforeLimit: true,
                    warningSent: false,
                    limitSent: true
                }
            });
            expect(result.ok && Object.keys(result.value[0].timebox ?? {}).sort()).toEqual([
                'counts',
                'limitSeconds',
                'limitSent',
                'onLimit',
                'taskId',
                'warnBeforeLimit',
                'warningSent'
            ]);
        });

        it('maps a missing timebox to null and a missing all-time total to 0', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({ tasks: [{ ...task, tracked_seconds_all_time: undefined }] })
            );

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value[0]).toMatchObject({
                trackedSecondsAllTime: 0,
                timebox: null
            });
        });

        it.each([
            ['an unknown counts', { ...timebox, counts: 'week' }],
            ['an unknown on_limit', { ...timebox, on_limit: 'beep' }],
            ['a fractional limit', { ...timebox, limit_seconds: 90.5 }],
            ['a string', 'soon']
        ])('keeps the task without a timebox for %s', async (_label, value) => {
            fetchMock.mockResolvedValue(jsonResponse({ tasks: [{ ...task, timebox: value }] }));

            const result = await listOrganizationTasks('token-123', 'atlas-labs');

            expect(result.ok && result.value).toHaveLength(1);
            expect(result.ok && result.value[0].timebox).toBeNull();
        });

        it('fills the main-side timebox cache for the organization', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ tasks: [{ ...task, timebox }] }));

            await listOrganizationTasks('token-123', 'atlas-labs');

            expect(getCachedTimebox('atlas-labs', 812)).toMatchObject({
                taskTitle: 'Design system audit',
                trackedSecondsToday: 6360,
                trackedSecondsAllTime: 41220,
                timebox: { limitSeconds: 10800 }
            });
        });
    });
});
