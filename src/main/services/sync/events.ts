type Listener = () => void;

const listeners = new Set<Listener>();

export function onSyncStateChanged(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function notifySyncStateChanged(): void {
    for (const listener of listeners) {
        listener();
    }
}
