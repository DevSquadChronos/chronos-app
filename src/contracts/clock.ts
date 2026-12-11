/** Trusted (server-anchored) time as seen by the main process. */
export interface ClockNow {
    /** Trusted epoch milliseconds when main answered. */
    nowMs: number;
    /** False while the app has not learned a server time yet (OS clock fallback). */
    verified: boolean;
}
