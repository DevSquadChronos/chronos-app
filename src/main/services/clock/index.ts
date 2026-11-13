import type { ClockAnchor, ClockState } from '@/main/types/clock';
import type { Instant } from '@/main/types/models';
import { CLOCK_CHANGE_NOTIFY_THRESHOLD_MS } from '@/main/constants/clock';
import { projectAnchor, sampleFromResponse, shouldReanchor } from './anchor';
import { notifyClockChanged } from './events';

let anchor: ClockAnchor | null = null;
let lastSampleMono: number | null = null;

export function recordServerDate(
    dateHeader: string | null | undefined,
    sentMono: number,
    receivedMono: number
): boolean {
    const sample = sampleFromResponse(dateHeader, sentMono, receivedMono);
    if (sample === null) return false;

    lastSampleMono = receivedMono;
    if (!shouldReanchor(anchor, sample)) return false;

    const previous = anchor;
    anchor = sample;

    if (
        previous === null ||
        Math.abs(sample.serverMs - projectAnchor(previous, sample.monoAtSync)) >=
            CLOCK_CHANGE_NOTIFY_THRESHOLD_MS
    ) {
        notifyClockChanged();
    }

    return true;
}

function trustedAt(mono: number): number {
    return anchor === null ? Date.now() : projectAnchor(anchor, mono);
}

/** `Date` whose no-argument constructor reads trusted time; `now()` is the live trusted epoch ms. */
export class TrustedDate extends Date {
    constructor(value?: number | string | Date) {
        super(value === undefined ? trustedAt(performance.now()) : value);
    }

    now(): number {
        return trustedAt(performance.now());
    }
}

export function trustedInstant(): Instant {
    const mono = performance.now();
    return { iso: new Date(trustedAt(mono)).toISOString(), mono };
}

export function isClockVerified(): boolean {
    return anchor !== null;
}

export function getClockOffsetMs(): number {
    return anchor === null ? 0 : new TrustedDate().now() - Date.now();
}

export function getClockState(): ClockState {
    const mono = performance.now();
    if (anchor === null) {
        return { serverMs: Date.now(), monoAtSync: mono, rttMs: null, verified: false };
    }

    return { ...anchor, verified: true };
}

export function getLastServerSampleMono(): number | null {
    return lastSampleMono;
}

export function resetClock(): void {
    anchor = null;
    lastSampleMono = null;
}

export { onClockChanged } from './events';
