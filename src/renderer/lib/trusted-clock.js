const RESYNC_MS = 60_000;

let anchor = null;
let syncGeneration = 0;
const listeners = new Set();

function trustedAt() {
    if (anchor === null) {
        return Date.now();
    }

    return anchor.trustedAtSync + (performance.now() - anchor.perfAtSync);
}

export class TrustedDate extends Date {
    constructor(...args) {
        super(...(args.length === 0 ? [trustedAt()] : args));
    }

    now() {
        return trustedAt();
    }
}

export function isTrustedClockSynced() {
    return anchor !== null;
}

export function onTrustedClockSynced(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export async function syncTrustedClock() {
    const getNow = window.api?.clock?.getNow;

    if (typeof getNow !== 'function') {
        return false;
    }

    const generation = ++syncGeneration;
    const sentAt = performance.now();

    try {
        const result = await getNow();
        const receivedAt = performance.now();

        if (generation !== syncGeneration || !Number.isFinite(result?.nowMs)) {
            return false;
        }

        const perfAtSync = sentAt + (receivedAt - sentAt) / 2;
        anchor = { trustedAtSync: result.nowMs, perfAtSync };
    } catch {
        return false;
    }

    for (const listener of listeners) {
        listener();
    }

    return true;
}

export function startTrustedClock() {
    let timer = null;
    let stopped = false;

    function schedule() {
        timer = setTimeout(() => {
            void syncTrustedClock();
            schedule();
        }, RESYNC_MS);
    }

    function resync() {
        if (stopped) {
            return;
        }

        void syncTrustedClock();
        clearTimeout(timer);
        schedule();
    }

    function onVisibilityChange() {
        if (document.visibilityState === 'visible') {
            resync();
        }
    }

    const unsubscribe = window.api?.clock?.onChanged?.(resync);

    window.addEventListener('focus', resync);
    document.addEventListener('visibilitychange', onVisibilityChange);
    resync();

    return () => {
        stopped = true;
        clearTimeout(timer);
        unsubscribe?.();
        window.removeEventListener('focus', resync);
        document.removeEventListener('visibilitychange', onVisibilityChange);
    };
}

export function resetTrustedClock() {
    anchor = null;
    syncGeneration += 1;
    listeners.clear();
}
