import { UPDATE_STATE, type UpdateStatus } from '@/contracts/update';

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

    for (const listener of listeners) listener();
}

export function onUpdateStateChanged(listener: Listener): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function takeDownloadedNotification(version: string): boolean {
    if (notifiedVersion === version) return false;

    notifiedVersion = version;

    return true;
}
