import { notifySyncStateChanged } from './events';

export type MediaQueueState = 'idle' | 'pending' | 'paused';

let paused = false;

export function isMediaQueuePaused(): boolean {
    return paused;
}

export function pauseAccountSync(): void {
    paused = true;
    notifySyncStateChanged();
}

export function resumeAccountSync(): void {
    paused = false;
    notifySyncStateChanged();
}

export function getMediaQueueState(hasPending: boolean): MediaQueueState {
    if (paused) return 'paused';

    return hasPending ? 'pending' : 'idle';
}
