import { describe, expect, it } from 'vitest';
import {
    parseDateHeader,
    projectAnchor,
    sampleFromResponse,
    shouldReanchor
} from '@/main/services/clock/anchor';

const HEADER = 'Fri, 13 Nov 2026 12:00:00 GMT';
const HEADER_MS = Date.UTC(2026, 10, 13, 12, 0, 0);

describe('parseDateHeader', () => {
    it('parses an RFC 7231 Date header', () => {
        expect(parseDateHeader(HEADER)).toBe(HEADER_MS);
    });

    it.each([null, undefined, '', 'not a date', 'Mon, 99 Foo 2026 99:99:99 GMT'])(
        'rejects an unparsable header %s',
        (header) => {
            expect(parseDateHeader(header)).toBeNull();
        }
    );

    it('rejects a header before 2024-01-01', () => {
        expect(parseDateHeader('Thu, 01 Jan 1970 00:00:00 GMT')).toBeNull();
        expect(parseDateHeader('Sun, 31 Dec 2023 23:59:59 GMT')).toBeNull();
    });

    it('rejects a header far in the future', () => {
        expect(parseDateHeader('Fri, 01 Jan 2200 00:00:00 GMT')).toBeNull();
    });
});

describe('sampleFromResponse', () => {
    it('estimates the server time at receipt as header plus half the round trip', () => {
        expect(sampleFromResponse(HEADER, 1_000, 1_300)).toEqual({
            serverMs: HEADER_MS + 150,
            monoAtSync: 1_300,
            rttMs: 300
        });
    });

    it('rejects a negative round trip', () => {
        expect(sampleFromResponse(HEADER, 2_000, 1_000)).toBeNull();
    });

    it('rejects a bogus header', () => {
        expect(sampleFromResponse('garbage', 1_000, 1_100)).toBeNull();
    });
});

describe('projectAnchor', () => {
    it('advances with the monotonic clock', () => {
        const anchor = { serverMs: HEADER_MS, monoAtSync: 500, rttMs: 10 };
        expect(projectAnchor(anchor, 60_500)).toBe(HEADER_MS + 60_000);
    });
});

describe('shouldReanchor', () => {
    const current = { serverMs: HEADER_MS, monoAtSync: 1_000, rttMs: 100 };

    it('accepts the first sample', () => {
        expect(shouldReanchor(null, current)).toBe(true);
    });

    it('accepts a sample with a lower or equal round trip', () => {
        expect(shouldReanchor(current, { serverMs: HEADER_MS, monoAtSync: 900, rttMs: 50 })).toBe(
            true
        );
        expect(
            shouldReanchor(current, { serverMs: HEADER_MS + 1_000, monoAtSync: 2_000, rttMs: 100 })
        ).toBe(true);
    });

    it('accepts a fresher sample whose round trip is at most twice the best', () => {
        expect(
            shouldReanchor(current, { serverMs: HEADER_MS + 9_000, monoAtSync: 10_000, rttMs: 200 })
        ).toBe(true);
    });

    it('keeps the anchor for a fresher sample with a much worse round trip that agrees', () => {
        expect(
            shouldReanchor(current, { serverMs: HEADER_MS + 9_000, monoAtSync: 10_000, rttMs: 201 })
        ).toBe(false);
    });

    it('keeps the anchor for an older sample with a worse round trip', () => {
        expect(shouldReanchor(current, { serverMs: HEADER_MS, monoAtSync: 900, rttMs: 150 })).toBe(
            false
        );
    });

    it('re-anchors when a worse sample proves the anchor stale, e.g. after system sleep', () => {
        const afterSleep = {
            serverMs: HEADER_MS + 9_000 + 3_600_000,
            monoAtSync: 10_000,
            rttMs: 1_000
        };
        expect(shouldReanchor(current, afterSleep)).toBe(true);
    });
});
