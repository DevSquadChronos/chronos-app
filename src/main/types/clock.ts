/** A server time learned from an HTTP `Date` header, pinned to the monotonic clock. */
export interface ClockAnchor {
    /** Estimated server epoch milliseconds when the response arrived. */
    serverMs: number;
    /** `performance.now()` when the response arrived. */
    monoAtSync: number;
    /** Round trip of the request that produced the anchor, in milliseconds. */
    rttMs: number;
}

/** Snapshot of the trusted clock; `verified` is false until a server time was learned. */
export interface ClockState {
    serverMs: number;
    monoAtSync: number;
    rttMs: number | null;
    verified: boolean;
}

/** One OS clock change seen by the monitor, as written to `clock-changes.log`. */
export interface ClockChange {
    /** Trusted time when the change was seen, ISO 8601. */
    detectedAt: string;
    /** OS wall clock after the change, ISO 8601. */
    osAt: string;
    /** Size of the jump in milliseconds; positive when the OS clock moved forward. */
    driftMs: number;
    /** Trusted time minus OS time after the change, in milliseconds (0 while unverified). */
    trustedOffsetMs: number;
}
