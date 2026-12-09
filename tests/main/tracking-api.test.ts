import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteThrottled } from '@/main/services/sync/backoff';
import { upsertTrackingSession } from '@/main/services/tracking/api';
import type { TrackingSession } from '@/main/types/models';

vi.mock('@/main/services/signing/key', () => ({
    getSigningKey: async () => ({ kind: 'success', data: { keyId: 'key-1', key: 'c2VjcmV0' } }),
    refreshSigningKey: async () => ({ kind: 'network-error' })
}));

vi.mock('@/main/services/sync/backoff', () => ({ noteThrottled: vi.fn() }));

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

function acceptedResponse(): Response {
    return jsonResponse(
        {
            session: {
                client_session_id: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                task_id: 501,
                started_at: '2026-09-04T13:00:00+00:00',
                status: 'paused',
                periods: [{ started_at: '2026-09-04T13:00:00Z', ended_at: '2026-09-04T13:25:00Z' }]
            }
        },
        202
    );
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
        ...overrides
    };
}

function lastBody(): Record<string, unknown> {
    return JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
}

describe('tracking api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.mocked(noteThrottled).mockClear();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('posts the session to the organization scoped path with the bearer token', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await upsertTrackingSession('token-123', session());

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas-labs/tracking/sessions'
        );
        expect(fetchMock.mock.calls[0][1].method).toBe('POST');
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
    });

    it('sends the whole session, in the backend contract shape', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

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
        fetchMock.mockResolvedValue(acceptedResponse());

        await upsertTrackingSession('token-123', session());

        const body = lastBody();

        expect(body.user_id).toBeUndefined();
        expect(body.task_title).toBeUndefined();
        expect(body.project_name).toBeUndefined();
        expect(JSON.stringify(body)).not.toContain('Offline sync');
        expect(JSON.stringify(body)).not.toContain('Mobile App');
    });

    it('never sends a duration for the backend to trust', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await upsertTrackingSession('token-123', session());

        expect(lastBody().duration_seconds).toBeUndefined();
        expect(lastBody().duration_ms).toBeUndefined();
    });

    it('signs the request', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await upsertTrackingSession('token-123', session());

        const headers = fetchMock.mock.calls[0][1].headers;

        expect(headers['X-Signature']).toMatch(/^v1=[0-9a-f]{64}$/);
        expect(headers['X-Signature-Key-Id']).toBe('key-1');
    });

    it('keeps the session retryable on a 400 signature rejection', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 400));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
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
        fetchMock.mockResolvedValue(acceptedResponse());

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

    it('reports project_archived on a 422 that names the archived project (DTT-337)', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(
                {
                    message: 'This project was archived. Time can no longer be tracked on it.',
                    errors: {
                        project: ['This project was archived. Time can no longer be tracked on it.']
                    }
                },
                422
            )
        );

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'project_archived' }
        });
    });

    it('keeps session_rejected on a 422 about another field (DTT-337)', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({ errors: { task_id: ['The selected task is not available.'] } }, 422)
        );

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'session_rejected' }
        });
    });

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
        fetchMock.mockResolvedValue(acceptedResponse());

        await upsertTrackingSession('token-123', session());

        expect(lastBody()).not.toHaveProperty('ended_at');
    });

    it('treats the 202 echo as accepted and returns nothing from it', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: undefined
        });
    });

    it.each([
        ['an empty body', {}],
        ['a body that is not an object', 'nope'],
        [
            'the removed server fields',
            { session: { id: 88, duration_seconds: 3000, time_entry_id: 4 } }
        ]
    ])('keeps the session accepted when the 202 carries %s', async (_label, body) => {
        fetchMock.mockResolvedValue(jsonResponse(body, 202));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: undefined
        });
    });

    it('keeps the session accepted when the 202 has no body at all', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 202,
            json: async () => {
                throw new SyntaxError('Unexpected end of JSON input');
            }
        } as unknown as Response);

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: true,
            value: undefined
        });
    });

    it('keeps the session retryable and backs it off on a 429', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 429));

        await expect(upsertTrackingSession('token-123', session())).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
        expect(noteThrottled).toHaveBeenCalledWith('0d6d7f8e-1a2b-4c3d-9e0f-112233445566');
    });

    it.each([500, 404, 422, 401, 400])('does not back the session off on a %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        await upsertTrackingSession('token-123', session());

        expect(noteThrottled).not.toHaveBeenCalled();
    });

    it('reports a running session with its last period still open', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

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
