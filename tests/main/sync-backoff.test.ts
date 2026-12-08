import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadBackoff() {
    vi.resetModules();

    return import('@/main/services/sync/backoff');
}

describe('sync backoff', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-07T12:00:00.000Z'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('is not backed off before any throttle', async () => {
        const { isBackedOff } = await loadBackoff();

        expect(isBackedOff('session-1')).toBe(false);
    });

    it('backs a session off for 30 seconds after the first throttle', async () => {
        const { noteThrottled, isBackedOff } = await loadBackoff();

        noteThrottled('session-1');

        expect(isBackedOff('session-1')).toBe(true);

        vi.advanceTimersByTime(29_999);
        expect(isBackedOff('session-1')).toBe(true);

        vi.advanceTimersByTime(1);
        expect(isBackedOff('session-1')).toBe(false);
    });

    it('doubles the delay on each consecutive throttle', async () => {
        const { noteThrottled, isBackedOff } = await loadBackoff();

        noteThrottled('session-1');
        vi.advanceTimersByTime(30_000);
        noteThrottled('session-1');

        vi.advanceTimersByTime(59_999);
        expect(isBackedOff('session-1')).toBe(true);

        vi.advanceTimersByTime(1);
        expect(isBackedOff('session-1')).toBe(false);

        noteThrottled('session-1');

        vi.advanceTimersByTime(119_999);
        expect(isBackedOff('session-1')).toBe(true);

        vi.advanceTimersByTime(1);
        expect(isBackedOff('session-1')).toBe(false);
    });

    it('caps the delay at 10 minutes', async () => {
        const { noteThrottled, isBackedOff } = await loadBackoff();

        for (let attempt = 0; attempt < 12; attempt += 1) {
            noteThrottled('session-1');
            vi.advanceTimersByTime(600_000);
        }

        noteThrottled('session-1');

        vi.advanceTimersByTime(599_999);
        expect(isBackedOff('session-1')).toBe(true);

        vi.advanceTimersByTime(1);
        expect(isBackedOff('session-1')).toBe(false);
    });

    it('keeps sessions independent', async () => {
        const { noteThrottled, isBackedOff } = await loadBackoff();

        noteThrottled('session-1');

        expect(isBackedOff('session-1')).toBe(true);
        expect(isBackedOff('session-2')).toBe(false);
    });

    it('clears the backoff and restarts from the base delay', async () => {
        const { noteThrottled, clearBackoff, isBackedOff } = await loadBackoff();

        noteThrottled('session-1');
        vi.advanceTimersByTime(30_000);
        noteThrottled('session-1');

        clearBackoff('session-1');

        expect(isBackedOff('session-1')).toBe(false);

        noteThrottled('session-1');

        vi.advanceTimersByTime(30_000);
        expect(isBackedOff('session-1')).toBe(false);
    });

    it('logs the session, step and delay without any payload', async () => {
        const { noteThrottled } = await loadBackoff();

        noteThrottled('session-1');

        expect(console.error).toHaveBeenCalledWith(
            '[sync] throttled, backing off',
            'session-1',
            'step',
            0,
            'delayMs',
            30_000
        );
    });
});
