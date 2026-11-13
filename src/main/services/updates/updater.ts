import { app, net, shell } from 'electron';
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, chmod, readdir, rm, writeFile } from 'node:fs/promises';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UPDATE_STATE, type UpdateStatus } from '@/contracts/update';
import { releaseAssetUrl, releasePageUrl } from '@/main/constants/updates';
import { installMacUpdate, type Tools } from './mac-install';
import { getUpdateStatus, setUpdateStatus } from './store';

const INITIAL_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const INSTALL_FAILED_MESSAGE =
    'Could not install the update. The download page has been opened so you can install it manually.';

let bound = false;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
let pendingVersion: string | null = null;
// The release zip electron-updater reported for the pending version: its name
// builds the download URL and its sha512 checks the download, when the member
// asks to self-install on macOS.
let pendingAsset: { url: string; sha512: string } | null = null;
// macOS applies updates itself (Squirrel cannot swap an unsigned bundle); every
// other platform lets electron-updater download and quitAndInstall as usual.
let macSelfInstall = false;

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

/** The real machine, built only when a self-install actually runs. */
function macTools(): Tools {
    return {
        execPath: process.execPath,
        pid: process.pid,
        tempDir: tmpdir(),
        // Electron's net (Chromium's stack), not Node's fetch: the undici bundled
        // with Electron 42 throws an uncaught `assert(!this.paused)` when the
        // server closes the socket while the body is under backpressure.
        download: async (url, file, onProgress) => {
            const res = await net.fetch(url, { redirect: 'follow' });

            if (!res.ok || !res.body) {
                throw new Error(`Download failed: ${res.status} ${res.statusText}`);
            }

            const total = Number(res.headers.get('content-length')) || 0;
            let received = 0;
            const meter = new Transform({
                transform(chunk: Buffer, _encoding, callback) {
                    received += chunk.length;

                    if (total > 0 && onProgress) {
                        onProgress(Math.min(100, Math.round((received / total) * 100)));
                    }

                    callback(null, chunk);
                }
            });

            await pipeline(
                Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
                meter,
                createWriteStream(file)
            );
        },
        // ditto, not unzip: a .app is full of symlinks inside its frameworks, and
        // only ditto puts them back as symlinks.
        sha512: async (file) => {
            const hash = createHash('sha512');

            await pipeline(createReadStream(file), hash);

            return hash.digest('base64');
        },
        removeDir: (dir) => rm(dir, { recursive: true, force: true }),
        unzip: (zip, dir) =>
            new Promise((resolve, reject) =>
                execFile('ditto', ['-x', '-k', zip, dir], (error) =>
                    error ? reject(error) : resolve()
                )
            ),
        readDir: (dir) => readdir(dir, { withFileTypes: true }),
        writable: (path) =>
            access(path, constants.W_OK).then(
                () => true,
                () => false
            ),
        writeScript: async (file, body) => {
            await writeFile(file, body);
            await chmod(file, 0o755);
        },
        // Detached and disowned: this process is about to quit, and the script's
        // whole job starts after that.
        spawnDetached: (file) =>
            spawn('/bin/bash', [file], { detached: true, stdio: 'ignore' }).unref(),
        quit: () => app.quit()
    };
}

export function initUpdater({
    macSelfInstall: selfInstall
}: { macSelfInstall?: boolean } = {}): void {
    if (bound) return;

    bound = true;
    macSelfInstall = selfInstall ?? process.platform === 'darwin';
    // Never download in the background on the self-install path: the zip is
    // fetched only when the member asks to apply it, so nothing is downloaded
    // that is never installed. Never auto-install on quit either — on macOS that
    // hands the swap to ShipIt after we exit and leaves a half-swapped bundle.
    autoUpdater.autoDownload = !macSelfInstall;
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
        const zip = info.files?.find((file) => file.url?.endsWith('.zip'));

        pendingAsset = zip?.url && zip.sha512 ? { url: zip.url, sha512: zip.sha512 } : null;
        setUpdateStatus({
            state: UPDATE_STATE.AVAILABLE,
            version: info.version,
            percent: null,
            message: null
        });
    });

    autoUpdater.on('update-not-available', () => {
        pendingVersion = null;
        pendingAsset = null;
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

    // electron-updater skips the check outside a packaged app without emitting
    // anything, which would leave the Settings button looking dead.
    if (!app.isPackaged) {
        setUpdateStatus({
            state: UPDATE_STATE.ERROR,
            version: null,
            percent: null,
            message: 'Updates are only available in the installed app.'
        });

        return getUpdateStatus();
    }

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

async function runMacInstall(version: string): Promise<void> {
    setUpdateStatus({
        state: UPDATE_STATE.DOWNLOADING,
        version,
        percent: 0,
        message: null
    });

    try {
        if (!pendingAsset) throw new Error('No verifiable asset for this release.');

        await installMacUpdate(
            {
                downloadUrl: releaseAssetUrl(version, pendingAsset.url),
                version,
                sha512: pendingAsset.sha512
            },
            macTools(),
            (percent) => {
                setUpdateStatus({
                    state: UPDATE_STATE.DOWNLOADING,
                    version,
                    percent,
                    message: null
                });
            }
        );
        // installMacUpdate spawns the swap and quits on success; nothing follows.
    } catch (error) {
        console.warn('[updates] self-install failed', version, error);
        setUpdateStatus({
            state: UPDATE_STATE.ERROR,
            version: null,
            percent: null,
            message: INSTALL_FAILED_MESSAGE
        });
        void shell.openExternal(releasePageUrl(version));
    }
}

export function quitAndInstall(): void {
    const { state, version } = getUpdateStatus();

    if (macSelfInstall) {
        // The member can apply as soon as a release is found: there is no prior
        // background download to wait for.
        if (state !== UPDATE_STATE.AVAILABLE && state !== UPDATE_STATE.DOWNLOADED) return;
        if (!version) return;

        void runMacInstall(version);

        return;
    }

    if (state !== UPDATE_STATE.DOWNLOADED) return;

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
