import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createTimebox,
    recordTimeboxShown,
    removeTimebox,
    updateTimebox
} from '@/main/services/timebox/api';
import type { TimeboxDraft } from '@/contracts/timebox';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        json: async () => body
    } as unknown as Response;
}

const draft: TimeboxDraft = {
    limitSeconds: 10800,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true
};

const serverTimebox = {
    task_id: 42,
    limit_seconds: 10800,
    counts: 'today',
    on_limit: 'notify',
    pauses_timer: false,
    warn_before_limit: true,
    warning_sent: false,
    limit_sent: false
};

const mappedTimebox = {
    taskId: 42,
    limitSeconds: 10800,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true,
    warningSent: false,
    limitSent: false
};

describe('timebox api service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('creates with a POST on the task timebox path and a snake_case body', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ timebox: serverTimebox }, 201));

        const result = await createTimebox('token-123', 'atlas-labs', 42, draft);

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/organizations\/atlas-labs\/tasks\/42\/timebox$/);
        expect(init.method).toBe('POST');
        expect(init.headers.Authorization).toBe('Bearer token-123');
        expect(JSON.parse(init.body)).toEqual({
            limit_seconds: 10800,
            counts: 'today',
            on_limit: 'notify',
            warn_before_limit: true
        });
        expect(result).toEqual({ ok: true, value: mappedTimebox });
    });

    it('updates with a PATCH', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ timebox: serverTimebox }));

        const result = await updateTimebox('token-123', 'atlas-labs', 42, draft);

        expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
        expect(result).toEqual({ ok: true, value: mappedTimebox });
    });

    it('returns unknown_error for an unparseable success body', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ timebox: { task_id: 42 } }, 201));

        await expect(createTimebox('token-123', 'atlas-labs', 42, draft)).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it.each([204, 404])('treats a %s on remove as removed', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse(undefined, status));

        const result = await removeTimebox('token-123', 'atlas-labs', 42);

        expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
        expect(result).toEqual({ ok: true, value: 42 });
    });

    it.each([
        [401, 'session_expired'],
        [403, 'forbidden'],
        [404, 'not_found'],
        [429, 'unknown_error'],
        [500, 'unknown_error']
    ])('maps HTTP %s on save to %s', async (status, code) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        await expect(updateTimebox('token-123', 'atlas-labs', 42, draft)).resolves.toEqual({
            ok: false,
            error: { code }
        });
    });

    it('maps a network failure to network_error', async () => {
        fetchMock.mockRejectedValue(new TypeError('offline'));

        await expect(createTimebox('token-123', 'atlas-labs', 42, draft)).resolves.toEqual({
            ok: false,
            error: { code: 'network_error' }
        });
    });

    it('maps a 422 to per-field messages', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse(
                {
                    message: 'Invalid',
                    errors: {
                        limit_seconds: ['The limit must be at least 1 minute.', 'other'],
                        task_id: ['This task already has a timebox.'],
                        on_limit: ['x'.repeat(400)],
                        surprise: ['dropped']
                    }
                },
                422
            )
        );

        const result = await createTimebox('token-123', 'atlas-labs', 42, draft);

        expect(result).toEqual({
            ok: false,
            error: {
                code: 'validation_failed',
                fields: {
                    limitSeconds: 'The limit must be at least 1 minute.',
                    taskId: 'This task already has a timebox.',
                    onLimit: 'x'.repeat(300)
                }
            }
        });
    });

    describe('recordTimeboxShown', () => {
        it('posts the kind to the notifications path', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ timebox: serverTimebox }));

            await expect(recordTimeboxShown('token-123', 'atlas-labs', 42, 'limit')).resolves.toBe(
                'reported'
            );

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toMatch(/\/tasks\/42\/timebox\/notifications$/);
            expect(init.method).toBe('POST');
            expect(JSON.parse(init.body)).toEqual({ kind: 'limit' });
        });

        it.each([
            [404, 'gone'],
            [422, 'gone'],
            [401, 'session_expired'],
            [403, 'gone'],
            [429, 'retry'],
            [500, 'retry']
        ])('answers HTTP %s with %s', async (status, outcome) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            await expect(
                recordTimeboxShown('token-123', 'atlas-labs', 42, 'warning')
            ).resolves.toBe(outcome);
        });

        it('answers a network failure with retry', async () => {
            fetchMock.mockRejectedValue(new TypeError('offline'));

            await expect(
                recordTimeboxShown('token-123', 'atlas-labs', 42, 'warning')
            ).resolves.toBe('retry');
        });
    });
});
