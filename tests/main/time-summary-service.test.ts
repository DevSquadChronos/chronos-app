import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { readTimeReport, readTimeSummary } from '@/main/services/time-summary';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

const FULL_SUMMARY = {
    summary: {
        today: 11280,
        week: 115920,
        previous_week: 107880,
        month: 231720,
        previous_month: 223680
    }
};

describe('time summary service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('maps the backend payload onto the contract', async () => {
        fetchMock.mockResolvedValue(jsonResponse(FULL_SUMMARY));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: true,
            value: {
                todaySeconds: 11280,
                weekSeconds: 115920,
                previousWeekSeconds: 107880,
                monthSeconds: 231720,
                previousMonthSeconds: 223680
            }
        });
    });

    it('asks for every period over the organization path', async () => {
        fetchMock.mockResolvedValue(jsonResponse(FULL_SUMMARY));

        await readTimeSummary('token-123', 'atlas-labs');

        const url = String(fetchMock.mock.calls[0][0]);

        expect(url).toContain('/api/organizations/atlas-labs/time-summary');

        for (const key of ['today', 'week', 'previous_week', 'month', 'previous_month']) {
            expect(decodeURIComponent(url)).toContain(`[key]=${key}`);
        }
    });

    it('sends the bearer token', async () => {
        fetchMock.mockResolvedValue(jsonResponse(FULL_SUMMARY));

        await readTimeSummary('token-123', 'atlas-labs');

        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
    });

    it('zeroes a missing period rather than failing the whole read', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ summary: { today: 60 } }));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: true,
            value: {
                todaySeconds: 60,
                weekSeconds: 0,
                previousWeekSeconds: 0,
                monthSeconds: 0,
                previousMonthSeconds: 0
            }
        });
    });

    it('zeroes a malformed period value', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({ summary: { today: 'lots', week: -5, month: 1.5, previous_week: null } })
        );

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: true,
            value: {
                todaySeconds: 0,
                weekSeconds: 0,
                previousWeekSeconds: 0,
                monthSeconds: 0,
                previousMonthSeconds: 0
            }
        });
    });

    it('zeroes everything when the envelope is malformed', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ nope: true }));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: true,
            value: {
                todaySeconds: 0,
                weekSeconds: 0,
                previousWeekSeconds: 0,
                monthSeconds: 0,
                previousMonthSeconds: 0
            }
        });
    });

    it('reports an expired session on 401', async () => {
        fetchMock.mockResolvedValue(jsonResponse({}, 401));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({
            ok: false,
            error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED }
        });
    });

    it.each([403, 404])('reports the organization as forbidden on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({ ok: false, error: { code: TASKS_ERROR_CODE.FORBIDDEN } });
    });

    it.each([422, 500])('reports an unknown error on %i', async (status) => {
        fetchMock.mockResolvedValue(jsonResponse({}, status));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({ ok: false, error: { code: TASKS_ERROR_CODE.UNKNOWN_ERROR } });
    });

    it('reports a network error when the request never completes', async () => {
        fetchMock.mockRejectedValue(new Error('offline'));

        const result = await readTimeSummary('token-123', 'atlas-labs');

        expect(result).toEqual({ ok: false, error: { code: TASKS_ERROR_CODE.NETWORK_ERROR } });
    });

    it('reads the activity of each period next to the totals', async () => {
        fetchMock.mockResolvedValue(
            jsonResponse({
                ...FULL_SUMMARY,
                activity: {
                    today: { tracked_seconds: 11280, idle_seconds: 600, manual_seconds: 0 },
                    week: { tracked_seconds: 115920, idle_seconds: 1800, manual_seconds: 3600 },
                    month: { tracked_seconds: 1, idle_seconds: 'bad', manual_seconds: 60 }
                }
            })
        );

        const result = await readTimeReport('token-123', 'atlas-labs');

        expect(result).toMatchObject({
            ok: true,
            value: {
                summary: { todaySeconds: 11280 },
                activity: {
                    today: { trackedSeconds: 11280, idleSeconds: 600, manualSeconds: 0 },
                    week: { trackedSeconds: 115920, idleSeconds: 1800, manualSeconds: 3600 },
                    month: { trackedSeconds: 1, idleSeconds: 0, manualSeconds: 60 }
                }
            }
        });
    });

    it('treats a backend without activity as zero activity', async () => {
        fetchMock.mockResolvedValue(jsonResponse(FULL_SUMMARY));

        const result = await readTimeReport('token-123', 'atlas-labs');

        expect(result).toMatchObject({
            ok: true,
            value: { activity: { today: { idleSeconds: 0, manualSeconds: 0 } } }
        });
    });

    it('asks for activity only from the CLI report, with a timeout', async () => {
        fetchMock.mockResolvedValue(jsonResponse(FULL_SUMMARY));

        await readTimeReport('token-123', 'atlas-labs', 20_000);
        await readTimeSummary('token-123', 'atlas-labs');

        const [reportUrl, reportInit] = fetchMock.mock.calls[0];
        const [summaryUrl, summaryInit] = fetchMock.mock.calls[1];

        expect(reportUrl).toContain('with_activity=1');
        expect(reportInit.signal).toBeInstanceOf(AbortSignal);
        expect(summaryUrl).not.toContain('with_activity');
        expect(summaryInit.signal).toBeUndefined();
    });
});
