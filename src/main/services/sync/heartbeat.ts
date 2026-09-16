export const DEFAULT_HEARTBEAT_INTERVAL_MS = 60_000;

let timer: ReturnType<typeof setInterval> | null = null;
let tick: (() => Promise<void>) | null = null;

export function startHeartbeat(
    onTick: () => Promise<void>,
    intervalMs: number = DEFAULT_HEARTBEAT_INTERVAL_MS
): void {
    stopHeartbeat();
    tick = onTick;
    timer = setInterval(() => void tick?.(), intervalMs);
}

export function stopHeartbeat(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
    tick = null;
}
