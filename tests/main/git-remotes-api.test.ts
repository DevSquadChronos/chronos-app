import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GIT_REMOTE_SEND_OUTCOME, postGitRemoteEvent } from '@/main/services/git-remotes/api';
import type { QueuedGitRemoteEvent } from '@/main/types/git-remotes';

const fetchMock = vi.fn();

function response(status: number, body: unknown = {}): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: '',
        json: async () => body
    } as unknown as Response;
}

function emptyResponse(status: number): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: '',
        json: async () => {
            throw new SyntaxError('Unexpected end of JSON input');
        }
    } as unknown as Response;
}

function event(overrides: Partial<QueuedGitRemoteEvent> = {}): QueuedGitRemoteEvent {
    return {
        id: '5d7c1a4e-9b2f-4c3a-8e1d-2f6b7a9c0d11',
        userId: 'member-1',
        organizationSlug: 'atlas labs',
        action: 'changed',
        repositoryPath: '/Users/ana/Projects/chronos',
        remoteName: 'origin',
        url: 'git@github.com:personal/chronos.git',
        previousUrl: 'https://github.com/org/chronos.git',
        occurredAt: '2026-10-15T12:00:00+00:00',
        uploadAttempts: 0,
        ...overrides
    };
}

function sentBody(): Record<string, unknown> {
    return JSON.parse(fetchMock.mock.calls[0][1].body as string);
}

describe('git remotes api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('posts a changed event with previous_url to the org-scoped path', async () => {
        fetchMock.mockResolvedValue(emptyResponse(202));

        await postGitRemoteEvent('token-123', event());

        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas%20labs/git-remote-events'
        );
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
        expect(sentBody()).toEqual({
            client_event_id: '5d7c1a4e-9b2f-4c3a-8e1d-2f6b7a9c0d11',
            action: 'changed',
            repository_path: '/Users/ana/Projects/chronos',
            remote_name: 'origin',
            url: 'git@github.com:personal/chronos.git',
            previous_url: 'https://github.com/org/chronos.git',
            occurred_at: '2026-10-15T12:00:00+00:00'
        });
    });

    it.each(['added', 'removed'] as const)('omits previous_url for %s', async (action) => {
        fetchMock.mockResolvedValue(emptyResponse(202));

        await postGitRemoteEvent('token-123', event({ action, previousUrl: null }));

        expect(sentBody()).not.toHaveProperty('previous_url');
    });

    it.each([
        [200, GIT_REMOTE_SEND_OUTCOME.ACCEPTED],
        [201, GIT_REMOTE_SEND_OUTCOME.ACCEPTED],
        [202, GIT_REMOTE_SEND_OUTCOME.ACCEPTED],
        [401, GIT_REMOTE_SEND_OUTCOME.UNAUTHORIZED],
        [403, GIT_REMOTE_SEND_OUTCOME.FORBIDDEN],
        [404, GIT_REMOTE_SEND_OUTCOME.NOT_FOUND],
        [422, GIT_REMOTE_SEND_OUTCOME.INVALID],
        [429, GIT_REMOTE_SEND_OUTCOME.RETRYABLE],
        [500, GIT_REMOTE_SEND_OUTCOME.RETRYABLE]
    ])('maps %i to %s', async (status, outcome) => {
        fetchMock.mockResolvedValue(response(status));

        await expect(postGitRemoteEvent('token-123', event())).resolves.toBe(outcome);
    });

    it('treats a 202 without a body as accepted', async () => {
        fetchMock.mockResolvedValue(emptyResponse(202));

        await expect(postGitRemoteEvent('token-123', event())).resolves.toBe(
            GIT_REMOTE_SEND_OUTCOME.ACCEPTED
        );
    });

    it('treats a network error as retryable', async () => {
        fetchMock.mockRejectedValue(new TypeError('offline'));

        await expect(postGitRemoteEvent('token-123', event())).resolves.toBe(
            GIT_REMOTE_SEND_OUTCOME.RETRYABLE
        );
    });
});
