import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    getClockOffsetMs,
    getClockState,
    isClockVerified,
    recordServerDate,
    resetClock,
    trustedInstant,
    TrustedDate
} from '@/main/services/clock';

const HEADER = 'Fri, 13 Nov 2026 12:00:00 GMT';
const HEADER_MS = Date.UTC(2026, 10, 13, 12, 0, 0);
const OS_MS = Date.UTC(2026, 10, 13, 11, 0, 0);

let mono = 0;

describe('trusted clock', () => {
    beforeEach(() => {
        resetClock();
        mono = 10_000;
        vi.spyOn(performance, 'now').mockImplementation(() => mono);
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(OS_MS);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('falls back to the OS clock, unverified, before any server time', () => {
        expect(isClockVerified()).toBe(false);
        expect(new TrustedDate().now()).toBe(OS_MS);
        expect(getClockOffsetMs()).toBe(0);
        expect(getClockState()).toMatchObject({ verified: false, rttMs: null });
    });

    it('switches to the server time on the first response', () => {
        expect(recordServerDate(HEADER, 9_800, 10_000)).toBe(true);

        expect(isClockVerified()).toBe(true);
        expect(new TrustedDate().now()).toBe(HEADER_MS + 100);
        expect(new TrustedDate()).toEqual(new Date(HEADER_MS + 100));
        expect(new TrustedDate().toISOString()).toBe(new Date(HEADER_MS + 100).toISOString());
        expect(getClockOffsetMs()).toBe(HEADER_MS + 100 - OS_MS);
        expect(getClockState()).toEqual({
            serverMs: HEADER_MS + 100,
            monoAtSync: 10_000,
            rttMs: 200,
            verified: true
        });
    });

    it('advances with the monotonic clock and ignores OS clock changes', () => {
        recordServerDate(HEADER, 10_000, 10_000);

        mono += 5_000;
        vi.setSystemTime(OS_MS - 86_400_000);
        vi.spyOn(Date, 'now').mockReturnValue(OS_MS + 7 * 86_400_000);

        expect(new TrustedDate().now()).toBe(HEADER_MS + 5_000);
        expect(trustedInstant()).toEqual({
            iso: new Date(HEADER_MS + 5_000).toISOString(),
            mono: 15_000
        });
    });

    it('ignores a bogus header and stays on the OS clock', () => {
        expect(recordServerDate('garbage', 9_900, 10_000)).toBe(false);
        expect(recordServerDate(null, 9_900, 10_000)).toBe(false);
        expect(recordServerDate('Thu, 01 Jan 1970 00:00:00 GMT', 9_900, 10_000)).toBe(false);

        expect(isClockVerified()).toBe(false);
        expect(new TrustedDate().now()).toBe(OS_MS);
    });

    it('ignores a bogus header once anchored', () => {
        recordServerDate(HEADER, 10_000, 10_000);

        expect(recordServerDate('garbage', 10_000, 10_010)).toBe(false);
        expect(new TrustedDate().now()).toBe(HEADER_MS);
    });

    it('prefers the sample with the lowest round trip', () => {
        recordServerDate(HEADER, 9_900, 10_000);
        mono = 10_100;
        expect(recordServerDate(HEADER, 9_100, 10_100)).toBe(false);

        expect(new TrustedDate().now()).toBe(HEADER_MS + 50 + 100);
        expect(getClockState().rttMs).toBe(100);
    });

    it('re-anchors on a fresher sample within twice the best round trip', () => {
        recordServerDate(HEADER, 9_900, 10_000);
        mono = 70_000;
        expect(recordServerDate('Fri, 13 Nov 2026 12:01:00 GMT', 69_820, 70_000)).toBe(true);

        expect(new TrustedDate().now()).toBe(HEADER_MS + 60_000 + 90);
    });

    it('works offline from the start and re-anchors silently later', () => {
        expect(trustedInstant()).toEqual({ iso: new Date(OS_MS).toISOString(), mono: 10_000 });

        mono = 20_000;
        vi.setSystemTime(OS_MS + 10_000);
        recordServerDate(HEADER, 20_000, 20_000);

        expect(isClockVerified()).toBe(true);
        expect(new TrustedDate().now()).toBe(HEADER_MS);
    });
});
