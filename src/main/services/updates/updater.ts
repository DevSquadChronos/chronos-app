import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater';
import { UPDATE_STATE, type UpdateStatus } from '@/contracts/update';
import { getUpdateStatus, setUpdateStatus } from './store';

const INITIAL_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

let bound = false;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
let pendingVersion: string | null = null;

function sanitize(error: unknown): string {
    if (error instanceof Error && error.message.includes('net::')) {
        return 'Could not reach the update server. Check your connection and try again.';
    }

    return 'Could not check for updates. Please try again later.';
}

function isBusy(): boolean {
    const { state } = getUpdateStatus();

    return state === UPDATE_STATE.CHECKING || state === UPDATE_STATE.DOWNLOADING;
}

export function initUpdater(): void {
    if (bound) return;

    bound = true;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = false;

    autoUpdater.on('checking-for-update', () => {
        setUpdateStatus({
            state: UPDATE_STATE.CHECKING,
            version: null,
            percent: null,
            message: null
        });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
        pendingVersion = info.version;
        setUpdateStatus({
            state: UPDATE_STATE.AVAILABLE,
            version: info.version,
            percent: null,
            message: null
        });
    });

    autoUpdater.on('update-not-available', () => {
        pendingVersion = null;
        setUpdateStatus({
            state: UPDATE_STATE.UP_TO_DATE,
            version: null,
            percent: null,
            message: null
        });
    });

    autoUpdater.on('download-progress', (progress: ProgressInfo) => {
        setUpdateStatus({
            state: UPDATE_STATE.DOWNLOADING,
            version: pendingVersion,
            percent: Math.round(progress.percent),
            message: null
        });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
        pendingVersion = null;
        setUpdateStatus({
            state: UPDATE_STATE.DOWNLOADED,
            version: info.version,
            percent: 100,
            message: null
        });
    });

    autoUpdater.on('error', (error: Error) => {
        setUpdateStatus({
            state: UPDATE_STATE.ERROR,
            version: null,
            percent: null,
            message: sanitize(error)
        });
    });
}

export async function checkForUpdates(): Promise<UpdateStatus> {
    if (isBusy()) return getUpdateStatus();

    try {
        await autoUpdater.checkForUpdates();
    } catch (error) {
        setUpdateStatus({
            state: UPDATE_STATE.ERROR,
            version: null,
            percent: null,
            message: sanitize(error)
        });
    }

    return getUpdateStatus();
}

export function quitAndInstall(): void {
    if (getUpdateStatus().state !== UPDATE_STATE.DOWNLOADED) return;

    autoUpdater.quitAndInstall();
}

export function startUpdateScheduler(): void {
    setTimeout(() => void checkForUpdates(), INITIAL_CHECK_DELAY_MS);

    intervalTimer = setInterval(() => void checkForUpdates(), CHECK_INTERVAL_MS);
}

export function stopUpdateScheduler(): void {
    if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = null;
    }
}
