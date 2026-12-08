import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedTimeReport } from '@/contracts/time-report';
import { uploadTimeReport } from '@/main/services/time-report/api';

vi.mock('@/main/services/signing/key', () => ({
    getSigningKey: async () => ({ kind: 'success', data: { keyId: 'key-1', key: 'c2VjcmV0' } })
}));

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

function acceptedResponse(): Response {
    return {
        ok: true,
        status: 202,
        json: async () => {
            throw new SyntaxError('Unexpected end of JSON input');
        }
    } as unknown as Response;
}

function entry(overrides: Partial<QueuedTimeReport> = {}): QueuedTimeReport {
    return {
        id: 'report-1',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:01:00.000Z',
        elapsedMs: 60_000,
        uploadAttempts: 0,
        ...overrides
    };
}

function lastBody(): Record<string, unknown> {
    return JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
}

describe('time report api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('patches the organization-scoped session time path with the bearer token', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadTimeReport('token-123', entry());

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toContain(
            '/api/organizations/atlas-labs/tracking/sessions/a1b2c3d4-1a2b-4c3d-9e0f-112233445566/time'
        );
        expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
    });

    it('sends captured_at and elapsed_ms, nothing else', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadTimeReport('token-123', entry());

        expect(lastBody()).toEqual({
            captured_at: '2026-09-04T13:01:00+00:00',
            elapsed_ms: 60_000
        });
    });

    it('returns ok on a 202 with no body, so the report is never resent', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({ ok: true });
    });

    it('classifies a 429 as throttled', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 429));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'throttled'
        });
    });

    it('returns ok on success', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({ ok: true });
    });

    it('signs the request', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadTimeReport('token-123', entry());

        const headers = fetchMock.mock.calls[0][1].headers;

        expect(headers['X-Signature']).toMatch(/^v1=[0-9a-f]{64}$/);
        expect(headers['X-Signature-Key-Id']).toBe('key-1');
    });

    it('classifies a 400 signature rejection as a signature failure, kept for retry', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 400));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'signature'
        });
    });

    it('classifies a network failure as retryable', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'retryable'
        });
    });

    it.each([401, 403])('classifies %i as an account-level failure', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'account'
        });
    });

    it.each([404, 422])('classifies %i as rejected', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'rejected'
        });
    });

    it('classifies a server fault as retryable', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 500));

        await expect(uploadTimeReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'retryable'
        });
    });
});
