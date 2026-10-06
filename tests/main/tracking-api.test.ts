import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { upsertTrackingSession } from '@/main/services/tracking/api';
import type { TrackingSession } from '@/main/types/models';

vi.mock('@/main/services/signing/key', () => ({
    getSigningKey: async () => ({ kind: 'success', data: { keyId: 'key-1', key: 'c2VjcmV0' } }),
    refreshSigningKey: async () => ({ kind: 'network-error' })
}));

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

function sessionResponse(timeEntryId: number | null = 4110): unknown {
    return { session: { id: 88, client_session_id: 'x', time_entry_id: timeEntryId } };
}

function session(overrides: Partial<TrackingSession> = {}): TrackingSession {
    return {
        clientSessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        userId: 'member-1',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'paused',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 3_000_000,
        runningSince: null,
        runningSinceMono: null,
        periods: [
            { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:25:00.000Z' },
            { startedAt: '2026-09-04T13:40:00.000Z', endedAt: '2026-09-04T14:05:00.000Z' }
        ],
        syncState: 'pending',
        timeEntryId: null,
        ...overrides
    };
}

function lastBody(): Record<string, unknown> {
    return JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
}

describe('tracking api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('posts the session to the organization scoped path with the bearer token', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas-labs/tracking/sessions'
        );
        expect(fetchMock.mock.calls[0][1].method).toBe('POST');
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
    });

    it('sends the whole session, in the backend contract shape', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        expect(lastBody()).toEqual({
            client_session_id: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
            task_id: 501,
            started_at: '2026-09-04T13:00:00.000Z',
            status: 'paused',
            periods: [
                { started_at: '2026-09-04T13:00:00.000Z', ended_at: '2026-09-04T13:25:00.000Z' },
                { started_at: '2026-09-04T13:40:00.000Z', ended_at: '2026-09-04T14:05:00.000Z' }
            ]
        });
    });

    it('never sends a user id, the task title, or the project name', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        const body = lastBody();

        expect(body.user_id).toBeUndefined();
        expect(body.task_title).toBeUndefined();
        expect(body.project_name).toBeUndefined();
        expect(JSON.stringify(body)).not.toContain('Offline sync');
        expect(JSON.stringify(body)).not.toContain('Mobile App');
    });

    it('never sends a duration for the backend to trust', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        expect(lastBody().duration_seconds).toBeUndefined();
        expect(lastBody().duration_ms).toBeUndefined();
    });

    it('signs the request', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        const headers = fetchMock.mock.calls[0][1].headers;

        expect(headers['X-Signature']).toMatch(/^v1=[0-9a-f]{64}$/);
        expect(headers['X-Signature-Key-Id']).toBe('key-1');
    });

    it('reports session_rejected on a 400 signature rejection, so it is never retried', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 400));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'session_rejected' }
        });
    });

    it('keeps the session retryable on a 409 outdated key that survived a refresh', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 409));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('encodes the slug into the path', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session({ organizationSlug: 'atlas labs' }));

        expect(fetchMock.mock.calls[0][0]).toContain('/api/organizations/atlas%20labs/tracking');
    });

    it.each([401, 403])(
        'reports session_expired on %i, an account-level problem (DTT-103)',
        async (status) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
        }
    );

    it.each([404, 422])(
        'reports session_rejected on %i, an item-level problem (DTT-103)',
        async (status) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
                ok: false,
                error: { code: 'session_rejected' }
            });
        }
    );

    it('reports unknown_error on a server fault, which stays retryable', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 500));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('resolves rather than throwing when the request fails', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('never sends an end timestamp for the session itself', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession('token-123', session());

        expect(lastBody()).not.toHaveProperty('ended_at');
    });

    it('returns the time entry the backend opened for the running period', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse(4110)));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: { timeEntryId: 4110, periods: [] }
        });
    });

    it('returns null when the backend reports no open period', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse(null)));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: { timeEntryId: null, periods: [] }
        });
    });

    it('returns the time entry of every period the backend projected', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({
                session: {
                    time_entry_id: null,
                    periods: [
                        { started_at: '2026-09-04T13:00:00.000Z', time_entry_id: 11 },
                        { started_at: '2026-09-04T13:40:00.000Z', time_entry_id: 12 }
                    ]
                }
            })
        );

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: {
                timeEntryId: null,
                periods: [
                    { startedAt: '2026-09-04T13:00:00.000Z', timeEntryId: 11 },
                    { startedAt: '2026-09-04T13:40:00.000Z', timeEntryId: 12 }
                ]
            }
        });
    });

    it('keeps a period whose entry the backend did not report as having no entry', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({
                session: {
                    time_entry_id: null,
                    periods: [{ started_at: '2026-09-04T13:00:00.000Z', time_entry_id: null }]
                }
            })
        );

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: {
                timeEntryId: null,
                periods: [{ startedAt: '2026-09-04T13:00:00.000Z', timeEntryId: null }]
            }
        });
    });

    it.each([
        ['a period without a start', { time_entry_id: 11 }],
        ['a period with a non-string start', { started_at: 5, time_entry_id: 11 }],
        [
            'a period with a non-numeric id',
            { started_at: '2026-09-04T13:00:00.000Z', time_entry_id: 'x' }
        ],
        ['a period with a zero id', { started_at: '2026-09-04T13:00:00.000Z', time_entry_id: 0 }],
        ['a period that is not an object', 'nope']
    ])('drops %s and keeps the valid ones', async (_label, bad) => {
        fetchMock.mockResolvedValue(
            jsonResponse({
                session: {
                    time_entry_id: null,
                    periods: [bad, { started_at: '2026-09-04T13:40:00.000Z', time_entry_id: 12 }]
                }
            })
        );

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: {
                timeEntryId: null,
                periods: [{ startedAt: '2026-09-04T13:40:00.000Z', timeEntryId: 12 }]
            }
        });
    });

    it.each([
        ['an older backend with no periods field', { session: { time_entry_id: null } }],
        ['periods that are not a list', { session: { time_entry_id: null, periods: 'nope' } }]
    ])('reports no periods for %s', async (_label, body) => {
        fetchMock.mockResolvedValue(jsonResponse(body));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: { timeEntryId: null, periods: [] }
        });
    });

    it.each([
        ['an empty body', {}],
        ['a session without the field', { session: {} }],
        ['a non-numeric id', { session: { time_entry_id: 'abc' } }],
        ['a fractional id', { session: { time_entry_id: 1.5 } }],
        ['a zero id', { session: { time_entry_id: 0 } }],
        ['a negative id', { session: { time_entry_id: -3 } }],
        ['a body that is not an object', 'nope']
    ])(
        'keeps the session synced with no time entry when the backend answers %s',
        async (_label, body) => {
            fetchMock.mockResolvedValue(jsonResponse(body));

            await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
                ok: true,
                value: { timeEntryId: null, periods: [] }
            });
        }
    );

    it('reports a running session with its last period still open', async () => {
        fetchMock.mockResolvedValue(jsonResponse(sessionResponse()));

        await upsertTrackingSession(
            'token-123',
            session({
                status: 'running',
                periods: [
                    { startedAt: '2026-09-04T13:00:00.000Z', endedAt: '2026-09-04T13:25:00.000Z' },
                    { startedAt: '2026-09-04T13:40:00.000Z', endedAt: null }
                ]
            })
        );

        expect(lastBody().status).toBe('running');
        expect(lastBody().periods).toEqual([
            { started_at: '2026-09-04T13:00:00.000Z', ended_at: '2026-09-04T13:25:00.000Z' },
            { started_at: '2026-09-04T13:40:00.000Z', ended_at: null }
        ]);
    });
});
