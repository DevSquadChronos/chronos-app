import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useRecentDayTotals from '@/renderer/hooks/use-recent-day-totals';

let latest;

function Probe({ slug, keys, token }) {
    latest = useRecentDayTotals(slug, keys, token);

    return null;
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return { promise, resolve, reject };
}

async function flush() {
    await act(async () => {
        await Promise.resolve();
    });
}

describe('useRecentDayTotals', () => {
    beforeEach(() => {
        latest = undefined;
        window.api = {
            tasks: {
                recentDayTotals: vi.fn().mockResolvedValue([
                    { taskId: 1, day: '2026-10-08', trackedSeconds: 1800 },
                    { taskId: 2, day: '2026-10-09', trackedSeconds: 60 }
                ])
            }
        };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('keys the totals by task and day', async () => {
        render(<Probe slug="acme" keys={['2026-10-08']} />);
        await flush();

        expect(window.api.tasks.recentDayTotals).toHaveBeenCalledWith('acme');
        expect(latest.get('1@2026-10-08')).toBe(1800);
        expect(latest.get('2@2026-10-09')).toBe(60);
        expect(latest.size).toBe(2);
    });

    it('stays empty and skips the request without an organization or past keys', async () => {
        const { rerender } = render(<Probe slug={null} keys={['2026-10-08']} />);
        await flush();

        expect(latest.size).toBe(0);
        expect(window.api.tasks.recentDayTotals).not.toHaveBeenCalled();

        rerender(<Probe slug="acme" keys={null} />);
        await flush();

        expect(latest.size).toBe(0);
        expect(window.api.tasks.recentDayTotals).not.toHaveBeenCalled();
    });

    it('clears previous totals when the organization or past keys go away', async () => {
        const { rerender } = render(<Probe slug="acme" keys={['2026-10-08']} />);
        await flush();
        expect(latest.size).toBe(2);

        rerender(<Probe slug={null} keys={['2026-10-08']} />);
        await flush();

        expect(latest.size).toBe(0);
    });

    it('resolves to an empty map when the bridge returns nothing', async () => {
        window.api.tasks.recentDayTotals.mockResolvedValue(undefined);

        render(<Probe slug="acme" keys={['2026-10-08']} />);
        await flush();

        expect(latest.size).toBe(0);
    });

    it('resolves to an empty map when the bridge is missing entirely', async () => {
        delete window.api;

        render(<Probe slug="acme" keys={['2026-10-08']} />);
        await flush();

        expect(latest.size).toBe(0);
    });

    it('resolves to an empty map when the fetch fails', async () => {
        window.api.tasks.recentDayTotals.mockRejectedValue(new Error('offline'));

        render(<Probe slug="acme" keys={['2026-10-08']} />);
        await flush();

        expect(latest.size).toBe(0);
    });

    it('refetches when the reload token changes', async () => {
        const { rerender } = render(<Probe slug="acme" keys={['2026-10-08']} token={0} />);
        await flush();
        expect(window.api.tasks.recentDayTotals).toHaveBeenCalledTimes(1);

        window.api.tasks.recentDayTotals.mockResolvedValue([
            { taskId: 3, day: '2026-10-08', trackedSeconds: 90 }
        ]);
        rerender(<Probe slug="acme" keys={['2026-10-08']} token={1} />);
        await flush();

        expect(window.api.tasks.recentDayTotals).toHaveBeenCalledTimes(2);
        expect(latest.get('3@2026-10-08')).toBe(90);
    });

    it('ignores a late successful response from a previous organization', async () => {
        const first = deferred();
        window.api.tasks.recentDayTotals
            .mockReturnValueOnce(first.promise)
            .mockResolvedValueOnce([{ taskId: 9, day: '2026-10-08', trackedSeconds: 5 }]);

        const { rerender } = render(<Probe slug="acme" keys={['2026-10-08']} />);
        rerender(<Probe slug="globex" keys={['2026-10-08']} />);
        await flush();
        expect(latest.get('9@2026-10-08')).toBe(5);

        await act(async () => {
            first.resolve([{ taskId: 1, day: '2026-10-08', trackedSeconds: 999 }]);
            await first.promise;
        });

        expect(latest.get('9@2026-10-08')).toBe(5);
        expect(latest.has('1@2026-10-08')).toBe(false);
    });

    it('ignores a late failure from a previous organization', async () => {
        const first = deferred();
        window.api.tasks.recentDayTotals
            .mockReturnValueOnce(first.promise)
            .mockResolvedValueOnce([{ taskId: 9, day: '2026-10-08', trackedSeconds: 5 }]);

        const { rerender } = render(<Probe slug="acme" keys={['2026-10-08']} />);
        rerender(<Probe slug="globex" keys={['2026-10-08']} />);
        await flush();

        await act(async () => {
            first.reject(new Error('late'));
            await first.promise.catch(() => {});
        });

        expect(latest.get('9@2026-10-08')).toBe(5);
    });

    it('does not apply a response that arrives after unmount', async () => {
        const pending = deferred();
        window.api.tasks.recentDayTotals.mockReturnValueOnce(pending.promise);

        const { unmount } = render(<Probe slug="acme" keys={['2026-10-08']} />);
        const before = latest;
        unmount();

        await act(async () => {
            pending.resolve([{ taskId: 1, day: '2026-10-08', trackedSeconds: 1 }]);
            await pending.promise;
        });

        expect(latest).toBe(before);
        expect(latest.size).toBe(0);
    });
});
