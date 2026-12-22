import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    RELEASES_OWNER,
    RELEASES_REPO,
    releaseAssetUrl,
    releasePageUrl
} from '@/main/constants/updates';

const pkg = JSON.parse(
    readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')
) as { build: { publish: { provider: string; owner: string; repo: string }[] } };

describe('release source', () => {
    it('matches the electron-builder publish target in package.json', () => {
        const publish = pkg.build.publish[0];

        expect(publish.provider).toBe('github');
        expect(publish.owner).toBe(RELEASES_OWNER);
        expect(publish.repo).toBe(RELEASES_REPO);
    });

    it('points at DevSquadChronos/chronos-app', () => {
        expect(RELEASES_OWNER).toBe('DevSquadChronos');
        expect(RELEASES_REPO).toBe('chronos-app');
    });

    it('builds asset and release page URLs on the same repository', () => {
        const prefix = `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/`;

        expect(releaseAssetUrl('1.2.3', 'Chronos-1.2.3-universal-mac.zip').startsWith(prefix)).toBe(
            true
        );
        expect(releasePageUrl('1.2.3').startsWith(prefix)).toBe(true);
    });
});
