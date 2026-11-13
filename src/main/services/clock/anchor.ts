import {
    CLOCK_DATE_HEADER_RESOLUTION_MS,
    CLOCK_MAX_SERVER_MS,
    CLOCK_MIN_SERVER_MS,
    CLOCK_RTT_TOLERANCE_FACTOR
} from '@/main/constants/clock';
import type { ClockAnchor } from '@/main/types/clock';

export function parseDateHeader(dateHeader: string | null | undefined): number | null {
    if (!dateHeader) return null;

    const ms = Date.parse(dateHeader);
    if (!Number.isFinite(ms)) return null;
    if (ms < CLOCK_MIN_SERVER_MS || ms > CLOCK_MAX_SERVER_MS) return null;

    return ms;
}

export function sampleFromResponse(
    dateHeader: string | null | undefined,
    sentMono: number,
    receivedMono: number
): ClockAnchor | null {
    const headerMs = parseDateHeader(dateHeader);
    if (headerMs === null) return null;
    if (!Number.isFinite(sentMono) || !Number.isFinite(receivedMono)) return null;

    const rttMs = receivedMono - sentMono;
    if (rttMs < 0) return null;

    return { serverMs: headerMs + rttMs / 2, monoAtSync: receivedMono, rttMs };
}

export function projectAnchor(anchor: ClockAnchor, mono: number): number {
    return anchor.serverMs + (mono - anchor.monoAtSync);
}

function contradicts(current: ClockAnchor, sample: ClockAnchor): boolean {
    const expected = projectAnchor(current, sample.monoAtSync);
    const tolerance = current.rttMs / 2 + sample.rttMs / 2 + 2 * CLOCK_DATE_HEADER_RESOLUTION_MS;

    return Math.abs(sample.serverMs - expected) > tolerance;
}

export function shouldReanchor(current: ClockAnchor | null, sample: ClockAnchor): boolean {
    if (current === null) return true;
    if (sample.rttMs <= current.rttMs) return true;

    const fresher = sample.monoAtSync > current.monoAtSync;
    if (!fresher) return false;
    if (sample.rttMs <= current.rttMs * CLOCK_RTT_TOLERANCE_FACTOR) return true;

    return contradicts(current, sample);
}
