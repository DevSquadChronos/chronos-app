import { lookup } from 'node:dns/promises';
import { networkInterfaces } from 'node:os';
import { notifySyncStateChanged } from './events';

const PROBE_HOSTNAME = 'dns.google';
const CHECK_TIMEOUT_MS = 5_000;

let timer: ReturnType<typeof setInterval> | null = null;
let online = true;

export function isOnline(): boolean {
    return online;
}

function setOnline(reachable: boolean): void {
    if (reachable === online) {
        return;
    }

    online = reachable;
    notifySyncStateChanged();
}

function hasActiveNetworkInterface(): boolean {
    return Object.values(networkInterfaces()).some((addresses) =>
        addresses?.some((address) => !address.internal)
    );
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

export async function checkConnectivity(): Promise<void> {
    if (!hasActiveNetworkInterface()) {
        setOnline(false);

        return;
    }

    try {
        await withTimeout(lookup(PROBE_HOSTNAME), CHECK_TIMEOUT_MS);
        setOnline(true);
    } catch {
        setOnline(false);
    }
}

export function startHeartbeat(onTick: () => Promise<void>, intervalMs: number): void {
    stopHeartbeat();
    timer = setInterval(() => void checkConnectivity().then(onTick), intervalMs);
}

export function stopHeartbeat(): void {
    if (timer === null) {
        return;
    }

    clearInterval(timer);
    timer = null;
}
