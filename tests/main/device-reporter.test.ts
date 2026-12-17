import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const getActiveOrganizationSlug = vi.fn();
const fetchMock = vi.fn();
const isOnline = vi.fn();

const DEVICE_INFO = {
    identifier: '8f0c3a5e-2b1d-4c7a-9e55-0d3b6f1a2c44',
    computer_name: 'Anas-MacBook-Pro.local',
    app_version: '0.2.0'
};

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args)
}));

vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: (...args: unknown[]) => getActiveOrganizationSlug(...args)
}));

vi.mock('@/main/services/sync/heartbeat', () => ({
    isOnline: () => isOnline()
}));

vi.mock('@/main/services/device/identity', () => ({
    getDeviceInfo: () => DEVICE_INFO
}));

function response(status: number): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: '',
        headers: { get: () => null },
        json: async () => ({})
    } as unknown as Response;
}

async function loadReporter() {
    vi.resetModules();

    return import('@/main/services/device/reporter');
}

const MINUTE = 60_000;

describe('device reporter', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
        fetchMock.mockReset();
        fetchMock.mockResolvedValue(response(204));
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        readSession.mockReturnValue({ token: 'secret-token' });
        getActiveOrganizationSlug.mockReturnValue('atlas');
        isOnline.mockReturnValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('reports the device to the active organization on the first tick', async () => {
        const { maybeReportDevice } = await loadReporter();

        await maybeReportDevice();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:8000/api/organizations/atlas/device');
        expect(init.method).toBe('PUT');
        expect(init.headers.Authorization).toBe('Bearer secret-token');
        expect(JSON.parse(init.body as string)).toEqual(DEVICE_INFO);
    });

    it('waits 55 minutes before reporting again', async () => {
        const { maybeReportDevice } = await loadReporter();

        await maybeReportDevice();
        vi.advanceTimersByTime(54 * MINUTE);
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(MINUTE);
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('reports right away when the active organization changes', async () => {
        const { maybeReportDevice } = await loadReporter();

        await maybeReportDevice();
        getActiveOrganizationSlug.mockReturnValue('globex');
        await maybeReportDevice();

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(fetchMock.mock.calls[1][0]).toBe(
            'http://localhost:8000/api/organizations/globex/device'
        );
    });

    it('reports right away when forced', async () => {
        const { maybeReportDevice } = await loadReporter();

        await maybeReportDevice();
        await maybeReportDevice({ force: true });

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does nothing without a session or an active organization', async () => {
        const { maybeReportDevice } = await loadReporter();

        readSession.mockReturnValue(null);
        await maybeReportDevice();
        readSession.mockReturnValue({ token: 'secret-token' });
        getActiveOrganizationSlug.mockReturnValue(null);
        await maybeReportDevice();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does nothing while offline', async () => {
        const { maybeReportDevice } = await loadReporter();

        isOnline.mockReturnValue(false);
        await maybeReportDevice({ force: true });

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('backs off after a server error', async () => {
        const { maybeReportDevice } = await loadReporter();

        fetchMock.mockResolvedValueOnce(response(500));
        await maybeReportDevice();
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(30_000);
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it.each([401, 403, 404, 422])(
        'waits for the next hourly report after a %i refusal',
        async (status) => {
            const { maybeReportDevice } = await loadReporter();

            fetchMock.mockResolvedValueOnce(response(status));
            await maybeReportDevice();
            vi.advanceTimersByTime(54 * MINUTE);
            await maybeReportDevice();
            expect(fetchMock).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(MINUTE);
            await maybeReportDevice();
            expect(fetchMock).toHaveBeenCalledTimes(2);
        }
    );

    it('backs off after being throttled', async () => {
        const { maybeReportDevice } = await loadReporter();

        fetchMock.mockResolvedValueOnce(response(429));
        await maybeReportDevice();
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(30_000);
        await maybeReportDevice();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('logs the HTTP status of a failed report', async () => {
        const { maybeReportDevice } = await loadReporter();

        fetchMock.mockResolvedValueOnce(response(500));
        await maybeReportDevice();

        expect(console.error).toHaveBeenCalledWith('[device] report failed', 'atlas', 500);
    });

    it('never logs the token', async () => {
        const { maybeReportDevice } = await loadReporter();

        fetchMock.mockResolvedValueOnce(response(500));
        await maybeReportDevice();

        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret-token');
    });
});
