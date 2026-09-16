export const DEFAULT_HEARTBEAT_INTERVAL_MS = 60_000;

let timer: ReturnType<typeof setInterval> | null = null;

export function startHeartbeat(
    onTick: () => Promise<void>,
    intervalMs: number = DEFAULT_HEARTBEAT_INTERVAL_MS
): void {
    stopHeartbeat();
    timer = setInterval(() => void onTick(), intervalMs);
}

export function stopHeartbeat(): void {
    if (timer === null) return;

    clearInterval(timer);
    timer = null;
}
