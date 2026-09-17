import { lookup } from 'node:dns/promises';
import { notifySyncStateChanged } from './events';

const PROBE_HOSTNAME = 'dns.google';
const CHECK_TIMEOUT_MS = 5_000;

let timer: ReturnType<typeof setInterval> | null = null;
let online = true;

export function isOnline(): boolean {
    return online;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(
            () => reject(new Error('connectivity check timed out')),
            timeoutMs
        );

        promise.then(
            (value) => {
                clearTimeout(timeout);
                resolve(value);
            },
            (error: unknown) => {
                clearTimeout(timeout);
                reject(error);
            }
        );
    });
}

async function checkConnectivity(): Promise<void> {
    let reachable: boolean;

    try {
        await withTimeout(lookup(PROBE_HOSTNAME), CHECK_TIMEOUT_MS);
        reachable = true;
    } catch {
        reachable = false;
    }

    if (reachable !== online) {
        online = reachable;
        notifySyncStateChanged();
    }
}

export function startHeartbeat(onTick: () => Promise<void>, intervalMs: number): void {
    stopHeartbeat();
    console.log(`Starting heartbeat with interval ${intervalMs}ms`);
    timer = setInterval(() => void checkConnectivity().then(onTick), intervalMs);
}

export function stopHeartbeat(): void {
    if (timer === null) return;

    clearInterval(timer);
    timer = null;
}
