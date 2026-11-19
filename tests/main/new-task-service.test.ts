import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinnedTask, listCreatableProjects } from '@/main/services/new-task';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

const DRAFT = {
    title: 'Pair with Ana',
    projectId: 7,
    description: 'Repro first'
};

const CREATED = {
    id: 128,
    title: 'Pair with Ana',
    project: { id: 7, name: 'Chronos' },
    tracked_seconds_today: 0,
    pinned_today: true,
    requested_by: { id: 15, name: 'Victor Lima', avatar: null }
};

describe('new task service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('listCreatableProjects', () => {
        it('reads the organization projects with the bearer token', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    projects: [
                        { id: 7, name: 'Chronos' },
                        { id: 3, name: 'Internal' }
                    ]
                })
            );

            const result = await listCreatableProjects('token-123', 'atlas-labs');

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toMatch(/\/api\/organizations\/atlas-labs\/projects$/);
            expect(init.method).toBe('GET');
            expect(init.headers.Authorization).toBe('Bearer token-123');
            expect(result).toEqual({
                ok: true,
                value: [
                    { id: 7, name: 'Chronos' },
                    { id: 3, name: 'Internal' }
                ]
            });
        });

        it('drops malformed projects', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    projects: [
                        { id: 7, name: 'Chronos' },
                        { id: 0, name: 'Zero' },
                        { id: 4, name: '' },
                        null
                    ]
                })
            );

            const result = await listCreatableProjects('token-123', 'atlas-labs');

            expect(result).toEqual({ ok: true, value: [{ id: 7, name: 'Chronos' }] });
        });

        it.each([
            [401, 'session_expired'],
            [403, 'forbidden'],
            [404, 'forbidden'],
            [500, 'unknown_error']
        ])('maps HTTP %s to %s', async (status, code) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            await expect(listCreatableProjects('token-123', 'atlas-labs')).resolves.toEqual({
                ok: false,
                error: { code }
            });
        });

        it('returns network_error when the request throws', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(listCreatableProjects('token-123', 'atlas-labs')).resolves.toEqual({
                ok: false,
                error: { code: 'network_error' }
            });
        });
    });

    describe('createPinnedTask', () => {
        it('posts the draft in the backend shape', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ task: CREATED }, 201));

            await createPinnedTask('token-123', 'atlas-labs', DRAFT);

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toMatch(/\/api\/organizations\/atlas-labs\/tasks$/);
            expect(init.method).toBe('POST');
            expect(JSON.parse(init.body)).toEqual({
                title: 'Pair with Ana',
                project_id: 7,
                description: 'Repro first'
            });
        });

        it('leaves the description out when there is none', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ task: CREATED }, 201));

            await createPinnedTask('token-123', 'atlas-labs', {
                title: 'Pair with Ana',
                projectId: 7
            });

            expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
                title: 'Pair with Ana',
                project_id: 7
            });
        });

        it('returns the created task as a workspace task', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ task: CREATED }, 201));

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: true,
                value: {
                    id: 128,
                    title: 'Pair with Ana',
                    project: { id: 7, name: 'Chronos' },
                    trackedSecondsToday: 0,
                    jiraKey: null,
                    lastTrackedAt: null,
                    requestedBy: { id: 15, name: 'Victor Lima', avatar: null },
                    pinnedToday: true,
                    calendarEventId: null,
                    trackedSecondsAllTime: 0,
                    timebox: null
                }
            });
        });

        it.each([
            ['no body', undefined],
            ['no task', {}],
            ['a malformed task', { task: { id: 'x' } }]
        ])('returns unknown_error for %s', async (_label, body) => {
            fetchMock.mockResolvedValue(jsonResponse(body, 201));

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });

        it('maps field errors from a 422', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        message: 'The title field is required.',
                        errors: {
                            title: ['The title field is required.', 'Second message'],
                            project_id: ['The selected project is not available.'],
                            description: ['x'.repeat(400)],
                            assign_to_me: ['ignored']
                        }
                    },
                    422
                )
            );

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: false,
                error: {
                    code: 'validation_failed',
                    fields: {
                        title: 'The title field is required.',
                        projectId: 'The selected project is not available.',
                        description: 'x'.repeat(300)
                    }
                }
            });
        });

        it('maps a 422 without field errors to validation_failed with no fields', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ message: 'Invalid.' }, 422));

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: false,
                error: { code: 'validation_failed', fields: {} }
            });
        });

        it.each([
            [401, 'session_expired'],
            [403, 'forbidden'],
            [404, 'forbidden'],
            [429, 'unknown_error'],
            [500, 'unknown_error']
        ])('maps HTTP %s to %s', async (status, code) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: false,
                error: { code }
            });
        });

        it('returns network_error when the request throws', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(createPinnedTask('token-123', 'atlas-labs', DRAFT)).resolves.toEqual({
                ok: false,
                error: { code: 'network_error' }
            });
        });
    });
});
