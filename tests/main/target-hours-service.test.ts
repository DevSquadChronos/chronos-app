import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDailyGoal } from '@/main/services/target-hours';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

const GOAL = {
    date: '2026-12-12',
    timezone: 'America/Sao_Paulo',
    goalSecondsNumerator: 432000,
    goalSecondsDenominator: 23,
    displayMinutes: 313
};

describe('target hours service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('maps the backend payload onto the contract', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ dailyGoal: GOAL }));

        const result = await readDailyGoal('token-123', 'atlas-labs');

        expect(result).toEqual({ ok: true, value: GOAL });
    });

    it('reads the daily goal over the organization path with the bearer token', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ dailyGoal: GOAL }));

        await readDailyGoal('token-123', 'atlas-labs');

        expect(String(fetchMock.mock.calls[0][0])).toContain(
            '/api/organizations/atlas-labs/target-hours/daily-goal'
        );
        expect(fetchMock.mock.calls[0][1].method).toBe('GET');
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
        expect(fetchMock.mock.calls[0][1].headers['X-Signature']).toBeUndefined();
    });

    it.each([
        ['an empty body', {}],
        ['a missing envelope', { goal: GOAL }],
        ['a null goal', { dailyGoal: null }],
        ['a malformed date', { dailyGoal: { ...GOAL, date: '12/12/2026' } }],
        ['an unknown timezone', { dailyGoal: { ...GOAL, timezone: 'Mars/Olympus' } }],
        ['an empty timezone', { dailyGoal: { ...GOAL, timezone: '' } }],
        ['a zero numerator', { dailyGoal: { ...GOAL, goalSecondsNumerator: 0 } }],
        ['a negative numerator', { dailyGoal: { ...GOAL, goalSecondsNumerator: -60 } }],
        ['a fractional numerator', { dailyGoal: { ...GOAL, goalSecondsNumerator: 1.5 } }],
        ['a zero denominator', { dailyGoal: { ...GOAL, goalSecondsDenominator: 0 } }],
        ['a string denominator', { dailyGoal: { ...GOAL, goalSecondsDenominator: '23' } }],
        ['a negative display value', { dailyGoal: { ...GOAL, displayMinutes: -1 } }],
        ['a missing display value', { dailyGoal: { ...GOAL, displayMinutes: undefined } }]
    ])('rejects %s instead of inventing a goal', async (_label, body) => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValue(jsonResponse(body));

        const result = await readDailyGoal('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
        expect(logged).toHaveBeenCalledWith('[target-hours] invalid daily goal payload');
    });

    it('does not log the rejected payload', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValue(
            jsonResponse({ dailyGoal: { ...GOAL, timezone: 'secret/zone' } })
        );

        await readDailyGoal('token-123', 'atlas-labs');

        expect(JSON.stringify(logged.mock.calls)).not.toContain('secret/zone');
    });

    it('reports an expired session on 401', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 401));

        expect(await readDailyGoal('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
    });

    it.each([403, 404])('reports the organization as forbidden on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        expect(await readDailyGoal('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.FORBIDDEN }
        });
    });

    it.each([429, 500])('reports an unknown error on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        expect(await readDailyGoal('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR }
        });
    });

    it('reports a network failure', async () => {
        fetchMock.mockRejectedValue(new TypeError('fetch failed'));

        expect(await readDailyGoal('token-123', 'atlas-labs')).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.NETWORK_ERROR }
        });
    });
});
