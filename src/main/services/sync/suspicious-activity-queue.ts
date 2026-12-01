import { notifySyncStateChanged } from './events';

let paused = false;

export function isSuspiciousActivityQueuePaused(): boolean {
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
