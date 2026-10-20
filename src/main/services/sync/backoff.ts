const BASE_MS = 30_000;
const CAP_MS = 600_000;

interface Backoff {
    step: number;
    until: number;
}

const backoffs = new Map<string, Backoff>();

export function noteThrottled(clientSessionId: string): void {
    const step = backoffs.get(clientSessionId)?.step ?? 0;
    const delayMs = Math.min(BASE_MS * 2 ** step, CAP_MS);

    backoffs.set(clientSessionId, { step: step + 1, until: Date.now() + delayMs });

    console.error(
        '[sync] throttled, backing off',
        clientSessionId,
        'step',
        step,
        'delayMs',
        delayMs
    );
}

export function isBackedOff(clientSessionId: string): boolean {
    const backoff = backoffs.get(clientSessionId);

    return backoff !== undefined && Date.now() < backoff.until;
}

export function clearBackoff(clientSessionId: string): void {
    backoffs.delete(clientSessionId);
}
