// Installing an update on macOS, where Squirrel cannot.
//
// The builds are not guaranteed to be signed, and Squirrel.Mac only swaps in an
// update signed by the installed app's identity — so on this platform
// electron-updater can find a release and download it, but never apply it. This
// does the same three moves a person would: fetch the zip, unpack it, put it
// where the old bundle is.
//
// The swap cannot happen in this process: the bundle being replaced is the one
// running. So the moves are written to a script that waits for our pid to go
// away, swaps, and launches the new app — the app's own replacement outlives it
// by design.
//
// Electron-free on purpose: everything with a decision in it is here, behind
// injected `Tools`, and testable under plain node (no disk or network touched
// in tests). The GitHub-specific URLs live in constants/updates.ts, not here.

import type { Dirent } from 'node:fs';

/**
 * The `.app` the running executable belongs to, or null outside a bundle
 * (`electron .` in dev, a CI run, a unit test).
 */
export function appBundlePath(execPath: string): string | null {
    const marker = '/Contents/MacOS/';
    const at = execPath.indexOf(marker);

    if (at < 0) {
        return null;
    }

    const bundle = execPath.slice(0, at);

    return bundle.endsWith('.app') ? bundle : null;
}

/** The single `.app` an unpacked zip holds, or null when it holds none. */
export function bundleInside(entries: Dirent[]): string | null {
    return entries.find((e) => e.isDirectory() && e.name.endsWith('.app'))?.name ?? null;
}

/** How long the swap script waits for the app to exit, in tenths of a second. */
export const WAIT_TICKS = 200;

/**
 * The swap, as a script that outlives us.
 *
 * Ordered so a failure leaves a working app behind: the old bundle is moved
 * aside rather than deleted, and restored if the new one cannot take its place.
 * Only the last step throws the old one away. The quarantine flag is cleared
 * because the zip was fetched by this process, not a browser, so Gatekeeper
 * would otherwise refuse a bundle nobody vouched for.
 */
export function swapScript(opts: { bundle: string; staged: string; pid: number }): string {
    if (!opts.bundle.endsWith('.app')) {
        throw new Error(`Refusing to swap ${opts.bundle}: not an .app bundle.`);
    }

    const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
    const bundle = q(opts.bundle);
    const staged = q(opts.staged);
    const backup = q(`${opts.bundle}.old`);

    return `#!/bin/bash
set -u
# The app is still quitting. Wait for it — replacing a bundle out from under a
# live process is what leaves a half-swapped app behind. If it is still there
# when the wait runs out, do nothing: the old app is running and working.
for _ in $(seq 1 ${WAIT_TICKS}); do
  kill -0 ${opts.pid} 2>/dev/null || break
  sleep 0.1
done
kill -0 ${opts.pid} 2>/dev/null && exit 1
rm -rf ${backup}
mv ${bundle} ${backup} || exit 1
if ! mv ${staged} ${bundle}; then
  mv ${backup} ${bundle}
  exit 1
fi
rm -rf ${backup}
xattr -dr com.apple.quarantine ${bundle} 2>/dev/null || true
open -n ${bundle}
`;
}

/** The machine this runs on, injected so the decisions above stay testable. */
export interface Tools {
    execPath: string;
    pid: number;
    /**
     * Where the zip, the unpacked bundle and the swap script live. Not the OS temp
     * dir: a download staged in the background can wait days for the member, and
     * macOS purges old files from $TMPDIR.
     */
    stageDir: string;
    /**
     * Fetch the zip to `file`, creating its directory. Rejects on a non-200, like
     * any failed download. `onProgress` reports 0–100 as bytes arrive, when the
     * server sends a length.
     */
    download: (url: string, file: string, onProgress?: (percent: number) => void) => Promise<void>;
    /** Base64 SHA-512 of `file` — the encoding electron-builder writes to `latest-mac.yml`. */
    sha512: (file: string) => Promise<string>;
    /** `rm -rf dir`; a missing dir is not an error. */
    removeDir: (dir: string) => Promise<void>;
    /** `ditto -x -k zip dir` — the unarchiver that keeps a bundle's symlinks. */
    unzip: (zip: string, dir: string) => Promise<void>;
    readDir: (dir: string) => Promise<Dirent[]>;
    /** Can we replace the bundle at all? False for an app in a read-only place. */
    writable: (path: string) => Promise<boolean>;
    writeScript: (file: string, body: string) => Promise<void>;
    /** Start the script detached, so it survives this process exiting. */
    spawnDetached: (file: string) => void;
    quit: () => void;
}

/** A release to fetch: the zip's URL and the sha512 the feed lists for it. */
export interface MacRelease {
    downloadUrl: string;
    version: string;
    sha512: string;
}

/** A downloaded, checked zip waiting for the member to apply it. */
export interface StagedUpdate {
    version: string;
    sha512: string;
    zip: string;
}

/** The bundle to replace, or a reason it cannot be replaced at all. */
async function installTarget(tools: Tools): Promise<string> {
    const bundle = appBundlePath(tools.execPath);

    if (!bundle) {
        throw new Error('Chronos is not running from an .app bundle.');
    }

    // The parent, not the bundle: the swap renames inside /Applications, which is
    // the permission that actually decides whether this can work.
    const parent = bundle.slice(0, bundle.lastIndexOf('/')) || '/';

    if (!(await tools.writable(parent))) {
        throw new Error(`${parent} is not writable.`);
    }

    return bundle;
}

// The quarantine flag is cleared after the swap, so this hash — from the same feed
// that announced the release — is what stands between a corrupted or swapped zip
// and a bundle that launches unchecked.
async function verify(zip: string, sha512: string, tools: Tools): Promise<void> {
    if ((await tools.sha512(zip)) !== sha512) {
        throw new Error('The downloaded update failed its checksum.');
    }
}

/**
 * Fetch and check `release` without touching the running app, so the member's
 * click later only has to swap. Refuses up front when the app could never be
 * replaced — nothing is downloaded that cannot be installed.
 */
export async function downloadMacUpdate(
    release: MacRelease,
    tools: Tools,
    onProgress?: (percent: number) => void
): Promise<StagedUpdate> {
    await installTarget(tools);

    const zip = `${tools.stageDir}/Chronos-${release.version}.zip`;

    await tools.download(release.downloadUrl, zip, onProgress);
    await verify(zip, release.sha512, tools);

    return { version: release.version, sha512: release.sha512, zip };
}

/**
 * Unpack a staged zip and hand the swap to a script before quitting. The zip is
 * checked again first: it may have sat on disk since it was downloaded.
 */
export async function applyMacUpdate(staged: StagedUpdate, tools: Tools): Promise<void> {
    const bundle = await installTarget(tools);

    await verify(staged.zip, staged.sha512, tools);

    const unpacked = `${tools.stageDir}/Chronos-${staged.version}`;

    // ditto merges into an existing dir, so a leftover from an earlier attempt
    // would mix into the bundle being staged.
    await tools.removeDir(unpacked);
    await tools.unzip(staged.zip, unpacked);

    const name = bundleInside(await tools.readDir(unpacked));

    if (!name) {
        throw new Error('The downloaded archive holds no .app bundle.');
    }

    const script = `${tools.stageDir}/chronos-swap-${staged.version}.sh`;

    await tools.writeScript(
        script,
        swapScript({ bundle, staged: `${unpacked}/${name}`, pid: tools.pid })
    );
    tools.spawnDetached(script);
    tools.quit();
}

/**
 * Download and apply in one go — the path when no background download is ready.
 * Throws with a reason the caller can act on (it falls back to opening the
 * release page — an update that cannot self-install must still be installable by
 * hand).
 */
export async function installMacUpdate(
    release: MacRelease,
    tools: Tools,
    onProgress?: (percent: number) => void
): Promise<void> {
    await applyMacUpdate(await downloadMacUpdate(release, tools, onProgress), tools);
}

/** Drop whatever an earlier run staged: after an update it is the old release. */
export async function clearStagedUpdates(tools: Tools): Promise<void> {
    await tools.removeDir(tools.stageDir);
}
