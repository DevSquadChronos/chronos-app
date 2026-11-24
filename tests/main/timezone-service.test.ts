import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMEZONE_ERROR_CODE } from '@/contracts/timezone';
import { readTimezoneState, saveTimezone } from '@/main/services/timezone';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: '',
        json: async () => body
    } as Response;
}

const FOLLOWING = { custom: null, organization: 'America/New_York', effective: 'America/New_York' };
const CUSTOM = {
    custom: 'America/Sao_Paulo',
    organization: 'America/New_York',
    effective: 'America/Sao_Paulo'
};

describe('timezone service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('readTimezoneState', () => {
        it('returns the default state when the member follows the organization', async () => {
            fetchMock.mockResolvedValue(jsonResponse(FOLLOWING));

            expect(await readTimezoneState('token-123', 'atlas-labs')).toEqual({
                ok: true,
                value: FOLLOWING
            });
        });

        it('returns the custom state', async () => {
            fetchMock.mockResolvedValue(jsonResponse(CUSTOM));

            expect(await readTimezoneState('token-123', 'atlas-labs')).toEqual({
                ok: true,
                value: CUSTOM
            });
        });

        it('reads over the organization path with the bearer token and no signature', async () => {
            fetchMock.mockResolvedValue(jsonResponse(FOLLOWING));

            await readTimezoneState('token-123', 'atlas-labs');

            expect(String(fetchMock.mock.calls[0][0])).toContain(
                '/api/organizations/atlas-labs/timezone'
            );
            expect(fetchMock.mock.calls[0][1].method).toBe('GET');
            expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
            expect(fetchMock.mock.calls[0][1].headers.Accept).toBe('application/json');
            expect(fetchMock.mock.calls[0][1].headers['X-Signature']).toBeUndefined();
        });

        it.each([
            ['an empty body', {}],
            ['a missing effective', { custom: null, organization: 'America/New_York' }],
            ['an undefined custom', { organization: 'America/New_York', effective: 'UTC' }],
            ['an unknown organization timezone', { ...FOLLOWING, organization: 'Mars/Olympus' }],
            ['an unknown effective timezone', { ...FOLLOWING, effective: 'Mars/Olympus' }],
            ['an unknown custom timezone', { ...CUSTOM, custom: 'Mars/Olympus' }],
            ['a numeric custom', { ...CUSTOM, custom: 3 }],
            ['an empty effective', { ...FOLLOWING, effective: '' }]
        ])('rejects %s as unknown_error', async (_label, body) => {
            fetchMock.mockResolvedValue(jsonResponse(body));

            expect(await readTimezoneState('token-123', 'atlas-labs')).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR }
            });
        });

        it.each([
            [401, TIMEZONE_ERROR_CODE.SESSION_EXPIRED],
            [403, TIMEZONE_ERROR_CODE.FORBIDDEN],
            [404, TIMEZONE_ERROR_CODE.NOT_FOUND],
            [422, TIMEZONE_ERROR_CODE.INVALID_TIMEZONE],
            [429, TIMEZONE_ERROR_CODE.RATE_LIMITED],
            [500, TIMEZONE_ERROR_CODE.UNKNOWN_ERROR]
        ])('maps %i to %s', async (status, code) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            expect(await readTimezoneState('token-123', 'atlas-labs')).toEqual({
                ok: false,
                error: { code }
            });
        });

        it('maps a network failure', async () => {
            fetchMock.mockRejectedValue(new TypeError('offline'));

            expect(await readTimezoneState('token-123', 'atlas-labs')).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.NETWORK_ERROR }
            });
        });
    });

    describe('saveTimezone', () => {
        it('puts the chosen timezone and returns the new state', async () => {
            fetchMock.mockResolvedValue(jsonResponse(CUSTOM));

            const result = await saveTimezone('token-123', 'atlas-labs', 'America/Sao_Paulo');

            expect(result).toEqual({ ok: true, value: CUSTOM });
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock.mock.calls[0][1].method).toBe('PUT');
            expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
                timezone: 'America/Sao_Paulo'
            });
            expect(String(fetchMock.mock.calls[0][0])).toContain(
                '/api/organizations/atlas-labs/timezone'
            );
        });

        it('sends an explicit null to follow the organization again', async () => {
            fetchMock.mockResolvedValue(jsonResponse(FOLLOWING));

            const result = await saveTimezone('token-123', 'atlas-labs', null);

            expect(result).toEqual({ ok: true, value: FOLLOWING });
            expect(fetchMock.mock.calls[0][1].body).toBe('{"timezone":null}');
        });

        it('keeps a legacy alias exactly as given', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ errors: { timezone: ['invalid'] } }, 422));

            await saveTimezone('token-123', 'atlas-labs', 'Asia/Calcutta');

            expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
                timezone: 'Asia/Calcutta'
            });
        });

        it('returns invalid_timezone on a 422', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ errors: { timezone: ['invalid'] } }, 422));

            expect(await saveTimezone('token-123', 'atlas-labs', 'Asia/Calcutta')).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.INVALID_TIMEZONE }
            });
        });

        it('rejects a malformed success body instead of inventing a state', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

            expect(await saveTimezone('token-123', 'atlas-labs', 'Asia/Tokyo')).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.UNKNOWN_ERROR }
            });
        });

        it.each([
            [401, TIMEZONE_ERROR_CODE.SESSION_EXPIRED],
            [403, TIMEZONE_ERROR_CODE.FORBIDDEN],
            [404, TIMEZONE_ERROR_CODE.NOT_FOUND],
            [429, TIMEZONE_ERROR_CODE.RATE_LIMITED]
        ])('maps %i to %s', async (status, code) => {
            fetchMock.mockResolvedValue(jsonResponse({}, status));

            expect(await saveTimezone('token-123', 'atlas-labs', 'Asia/Tokyo')).toEqual({
                ok: false,
                error: { code }
            });
        });

        it('maps a network failure', async () => {
            fetchMock.mockRejectedValue(new TypeError('offline'));

            expect(await saveTimezone('token-123', 'atlas-labs', 'Asia/Tokyo')).toEqual({
                ok: false,
                error: { code: TIMEZONE_ERROR_CODE.NETWORK_ERROR }
            });
        });
    });
});
