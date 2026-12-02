import { UPDATE_STATE } from '@/contracts/update';
import type { UpdateState, UpdateStatus } from '@/contracts/update';

type Listener = () => void;

const listeners = new Set<Listener>();

let status: UpdateStatus = {
    state: UPDATE_STATE.IDLE,
    version: null,
    percent: null,
    message: null
};

let notifiedVersion: string | null = null;

export function getUpdateStatus(): UpdateStatus {
    return status;
}

export function setUpdateStatus(next: UpdateStatus): void {
    status = next;

    for (const listener of listeners) {
        listener();
    }
}

export function onUpdateStateChanged(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function takeDownloadedNotification(version: string): boolean {
    if (notifiedVersion === version) {
        return false;
    }

    notifiedVersion = version;

    return true;
}

/**
 * Whether moving from `previous` to `next` is the moment to tell the member about
 * an update: it is downloaded and ready, or (macOS) its background download failed
 * and Settings can still install it.
 */
export function isUpdateReadyMoment(previous: UpdateState, next: UpdateStatus): boolean {
    if (!next.version) {
        return false;
    }

    if (next.state === UPDATE_STATE.DOWNLOADED) {
        return true;
    }

    return next.state === UPDATE_STATE.AVAILABLE && previous === UPDATE_STATE.DOWNLOADING;
}
