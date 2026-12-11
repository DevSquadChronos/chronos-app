import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedActivityReport } from '@/contracts/activity';
import { uploadActivityReport } from '@/main/services/activity-report/api';
import { digestJson, signRequest } from '@/main/services/signing/sign';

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

function entry(overrides: Partial<QueuedActivityReport> = {}): QueuedActivityReport {
    return {
        id: 'report-1',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:01:00.000Z',
        mouseActivityPercent: 40,
        keyboardActivityPercent: 60,
        keystrokes: 57,
        mouseMovements: 210,
        meetingApp: null,
        uploadAttempts: 0,
        ...overrides
    };
}

describe('activity report api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('posts the counters to the session activity path with the bearer token', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadActivityReport('token-123', entry());

        const [url, init] = fetchMock.mock.calls[0];

        expect(url).toContain(
            '/api/organizations/atlas-labs/tracking/sessions/a1b2c3d4-1a2b-4c3d-9e0f-112233445566/activity'
        );
        expect(init.method).toBe('POST');
        expect(init.headers.Authorization).toBe('Bearer token-123');
        expect(JSON.parse(init.body as string)).toEqual({
            captured_at: '2026-09-04T13:01:00+00:00',
            mouse_activity_percent: 40,
            keyboard_activity_percent: 60,
            keystrokes: 57,
            mouse_movements: 210,
            meeting_app: null
        });
    });

    it.each([
        'zoom',
        'microsoft_teams',
        'google_meet',
        'slack_huddle',
        'discord',
        'other'
    ] as const)('sends %s as the meeting app of the minute', async (meetingApp) => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadActivityReport('token-123', entry({ meetingApp }));

        expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual(
            expect.objectContaining({ meeting_app: meetingApp })
        );
    });

    it('signs the body that carries the raw counts', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadActivityReport('token-123', entry());

        const [, init] = fetchMock.mock.calls[0];
        const expected = signRequest(
            { keyId: 'key-1', key: 'c2VjcmV0' },
            'POST',
            '/api/organizations/atlas-labs/tracking/sessions/a1b2c3d4-1a2b-4c3d-9e0f-112233445566/activity',
            digestJson(init.body as string)
        );

        expect(init.body).toContain('"keystrokes":57');
        expect(init.headers['X-Signature']).toBe(expected['X-Signature']);
    });

    it('sends null counts when the tracker could not measure them', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadActivityReport('token-123', entry({ keystrokes: null, mouseMovements: null }));

        const [, init] = fetchMock.mock.calls[0];

        expect(JSON.parse(init.body as string)).toMatchObject({
            keystrokes: null,
            mouse_movements: null
        });
    });

    it('returns ok on a 202 with no body', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({ ok: true });
    });

    it('classifies a 429 as throttled', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 429));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'throttled'
        });
    });

    it('signs the request', async () => {
        fetchMock.mockResolvedValue(acceptedResponse());

        await uploadActivityReport('token-123', entry());

        const headers = fetchMock.mock.calls[0][1].headers;

        expect(headers['X-Signature']).toMatch(/^v1=[0-9a-f]{64}$/);
        expect(headers['X-Signature-Key-Id']).toBe('key-1');
    });

    it('classifies a dropped connection as retryable', async () => {
        fetchMock.mockRejectedValue(new TypeError('fetch failed'));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'retryable'
        });
    });

    it('classifies a 5xx as retryable', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 500));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'retryable'
        });
    });

    it('classifies a 401 as an account failure', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 401));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'account'
        });
    });

    it('classifies a 403 as rejected, since the organization refused this member', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 403));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'rejected'
        });
    });

    it('classifies a 404 as rejected', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 404));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'rejected'
        });
    });

    it('classifies a 400 signature rejection as a signature failure, kept for retry', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 400));

        await expect(uploadActivityReport('token-123', entry())).resolves.toEqual({
            ok: false,
            errorKind: 'signature'
        });
    });
});
