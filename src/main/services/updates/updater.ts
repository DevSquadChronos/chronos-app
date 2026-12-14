import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { access, chmod, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { app, net, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { ProgressInfo, UpdateInfo } from 'electron-updater';
import { UPDATE_STATE } from '@/contracts/update';
import type { UpdateStatus } from '@/contracts/update';
import { releaseAssetUrl, releasePageUrl } from '@/main/constants/updates';
import {
    applyMacUpdate,
    clearStagedUpdates,
    downloadMacUpdate,
    installMacUpdate
} from './mac-install';
import type { MacRelease, StagedUpdate, Tools } from './mac-install';
import { getUpdateStatus, setUpdateStatus } from './store';

const INITIAL_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const INSTALL_FAILED_MESSAGE =
    'Could not install the update. The download page has been opened so you can install it manually.';

let bound = false;
let intervalTimer: ReturnType<typeof setInterval> | null = null;
let pendingVersion: string | null = null;
// The release zip electron-updater reported for the pending version: its name
// builds the download URL and its sha512 checks the download.
let pendingAsset: { url: string; sha512: string } | null = null;
// The release downloaded in the background on macOS, waiting for the member.
let staged: StagedUpdate | null = null;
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

/** The real machine, built only when the self-install path touches it. */
function macTools(): Tools {
    return {
        execPath: process.execPath,
        pid: process.pid,
        stageDir: join(app.getPath('userData'), 'pending-update'),
        // Electron's net (Chromium's stack), not Node's fetch: the undici bundled
        // with Electron 42 throws an uncaught `assert(!this.paused)` when the
        // server closes the socket while the body is under backpressure.
        download: async (url, file, onProgress) => {
            const res = await net.fetch(url, { redirect: 'follow' });

            if (!res.ok || !res.body) {
                throw new Error(`Download failed: ${res.status} ${res.statusText}`);
            }

            await mkdir(dirname(file), { recursive: true });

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
        sha512: async (file) => {
            const hash = createHash('sha512');

            await pipeline(createReadStream(file), hash);

            return hash.digest('base64');
        },
        removeDir: (dir) => rm(dir, { recursive: true, force: true }),
        // ditto, not unzip: a .app is full of symlinks inside its frameworks, and
        // only ditto puts them back as symlinks.
        unzip: (zip, dir) =>
            new Promise((resolve, reject) =>
                execFile('/usr/bin/ditto', ['-x', '-k', zip, dir], (error) =>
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
    if (bound) {
        return;
    }

    bound = true;
    macSelfInstall = selfInstall ?? process.platform === 'darwin';
    // On the self-install path the zip is downloaded here, not by electron-updater
    // (Squirrel could never apply it). Never auto-install on quit either — on
    // macOS that hands the swap to ShipIt after we exit and leaves a half-swapped
    // bundle.
    autoUpdater.autoDownload = !macSelfInstall;
    autoUpdater.autoInstallOnAppQuit = false;

    if (macSelfInstall) {
        clearStagedUpdates(macTools()).catch((error: unknown) => {
            console.warn('[updates] could not clear the staged update', error);
        });
    }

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

        if (macSelfInstall && staged?.version === info.version) {
            setUpdateStatus({
                state: UPDATE_STATE.DOWNLOADED,
                version: info.version,
                percent: 100,
                message: null
            });

            return;
        }

        setUpdateStatus({
            state: UPDATE_STATE.AVAILABLE,
            version: info.version,
            percent: null,
            message: null
        });

        if (macSelfInstall) {
            void downloadInBackground(info.version);
        }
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
    if (isBusy()) {
        return getUpdateStatus();
    }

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

function releaseFor(version: string): MacRelease | null {
    if (!pendingAsset) {
        return null;
    }

    return {
        downloadUrl: releaseAssetUrl(version, pendingAsset.url),
        version,
        sha512: pendingAsset.sha512
    };
}

// Capped at 99: the card reads 100 as "installing", and a finished download still
// has its hash checked before it is ready.
function reportProgress(version: string): (percent: number) => void {
    return (percent) => {
        setUpdateStatus({
            state: UPDATE_STATE.DOWNLOADING,
            version,
            percent: Math.min(percent, 99),
            message: null
        });
    };
}

/**
 * Fetch and check the release as soon as it is found, so the member's click only
 * swaps. A failure is quiet — no browser opens on its own: the card offers
 * Download & install, which retries and falls back to the release page.
 */
async function downloadInBackground(version: string): Promise<void> {
    const release = releaseFor(version);

    if (!release) {
        return;
    }

    setUpdateStatus({ state: UPDATE_STATE.DOWNLOADING, version, percent: 0, message: null });

    try {
        staged = await downloadMacUpdate(release, macTools(), reportProgress(version));
        setUpdateStatus({
            state: UPDATE_STATE.DOWNLOADED,
            version,
            percent: 100,
            message: null
        });
    } catch (error) {
        console.warn('[updates] background download failed', version, error);
        setUpdateStatus({ state: UPDATE_STATE.AVAILABLE, version, percent: null, message: null });
    }
}

async function runMacInstall(version: string): Promise<void> {
    setUpdateStatus({
        state: UPDATE_STATE.DOWNLOADING,
        version,
        percent: staged?.version === version ? 100 : 0,
        message: null
    });

    try {
        if (staged?.version === version) {
            await applyMacUpdate(staged, macTools());
        } else {
            const release = releaseFor(version);

            if (!release) {
                throw new Error('No verifiable asset for this release.');
            }

            await installMacUpdate(release, macTools(), reportProgress(version));
        }
        // Both spawn the swap and quit on success; nothing follows.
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
        // Downloaded: swap the staged zip. Available: the background download
        // failed or never ran, so download and swap in one go.
        if (state !== UPDATE_STATE.AVAILABLE && state !== UPDATE_STATE.DOWNLOADED) {
            return;
        }

        if (!version) {
            return;
        }

        void runMacInstall(version);

        return;
    }

    if (state !== UPDATE_STATE.DOWNLOADED) {
        return;
    }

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
