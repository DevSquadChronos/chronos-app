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
