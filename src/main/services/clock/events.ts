type ClockChangedListener = () => void;

const listeners = new Set<ClockChangedListener>();

export function onClockChanged(listener: ClockChangedListener): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export function notifyClockChanged(): void {
    for (const listener of listeners) {
        try {
            listener();
        } catch (error) {
            console.error('[clock] change listener failed', error);
        }
    }
}
