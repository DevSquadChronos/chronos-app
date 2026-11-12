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

    if (at < 0) return null;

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
    tempDir: string;
    /**
     * Fetch the zip to `file`. Rejects on a non-200, like any failed download.
     * `onProgress` reports 0–100 as bytes arrive, when the server sends a length.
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

/**
 * Fetch `version` from `downloadUrl`, stage it beside the installed bundle, and
 * hand the swap to a script before quitting. Throws with a reason the caller can
 * act on (it falls back to opening the release page — an update that cannot
 * self-install must still be installable by hand).
 */
export async function installMacUpdate(
    opts: { downloadUrl: string; version: string; sha512: string },
    tools: Tools,
    onProgress?: (percent: number) => void
): Promise<void> {
    const bundle = appBundlePath(tools.execPath);

    if (!bundle) throw new Error('Chronos is not running from an .app bundle.');

    // The parent, not the bundle: the swap renames inside /Applications, which is
    // the permission that actually decides whether this can work.
    const parent = bundle.slice(0, bundle.lastIndexOf('/')) || '/';

    if (!(await tools.writable(parent))) throw new Error(`${parent} is not writable.`);

    const zip = `${tools.tempDir}/Chronos-${opts.version}.zip`;
    const unpacked = `${tools.tempDir}/Chronos-${opts.version}`;

    await tools.download(opts.downloadUrl, zip, onProgress);

    // The quarantine flag is cleared after the swap, so this hash — from the same
    // feed that announced the release — is what stands between a corrupted or
    // swapped zip and a bundle that launches unchecked.
    if ((await tools.sha512(zip)) !== opts.sha512) {
        throw new Error('The downloaded update failed its checksum.');
    }

    // ditto merges into an existing dir, so a leftover from an earlier attempt
    // would mix into the bundle being staged.
    await tools.removeDir(unpacked);
    await tools.unzip(zip, unpacked);

    const name = bundleInside(await tools.readDir(unpacked));

    if (!name) throw new Error('The downloaded archive holds no .app bundle.');

    const script = `${tools.tempDir}/chronos-swap-${opts.version}.sh`;

    await tools.writeScript(
        script,
        swapScript({ bundle, staged: `${unpacked}/${name}`, pid: tools.pid })
    );
    tools.spawnDetached(script);
    tools.quit();
}
