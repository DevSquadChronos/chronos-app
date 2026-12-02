// GitHub release host the macOS self-install downloads from. Mirrors the
// `build.publish` block in package.json; electron-updater reads the same feed
// from the bundled app-update.yml. Keep it secret-free (no token in the app).
export const RELEASES_OWNER = 'DevSquadTimeTracker';
export const RELEASES_REPO = 'chronos-releases';

/** The asset download URL for a release file (e.g. the universal `-mac.zip`). */
export function releaseAssetUrl(version: string, fileName: string): string {
    return `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/releases/download/v${version}/${fileName}`;
}

/** The human release page, used as the fallback when a self-install fails. */
export function releasePageUrl(version: string): string {
    return `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/releases/tag/v${version}`;
}
