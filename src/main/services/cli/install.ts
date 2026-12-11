import { existsSync, lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { CLI_COMMAND_NAME } from '@/main/constants/cli';

const SHIM_SUFFIX = join('bin', CLI_COMMAND_NAME);

const APP_SHIM_SUFFIX = join('.app', 'Contents', 'Resources', SHIM_SUFFIX);

function isTemporaryLocation(resourcesPath: string): boolean {
    return resourcesPath.includes('/AppTranslocation/') || resourcesPath.startsWith('/Volumes/');
}

export function cliLinkPath(home: string = homedir()): string {
    return join(home, '.local', 'bin', CLI_COMMAND_NAME);
}

export function cliShimPath(resourcesPath: string): string {
    return join(resourcesPath, SHIM_SUFFIX);
}

function currentLinkTarget(linkPath: string): string | null | undefined {
    try {
        return lstatSync(linkPath).isSymbolicLink() ? readlinkSync(linkPath) : null;
    } catch {
        return undefined;
    }
}

export function installCliLink(resourcesPath: string, home: string = homedir()): boolean {
    const target = cliShimPath(resourcesPath);
    const linkPath = cliLinkPath(home);

    if (!existsSync(target) || isTemporaryLocation(resourcesPath)) {
        return false;
    }

    const existing = currentLinkTarget(linkPath);

    if (existing === target) {
        return false;
    }

    if (existing === null) {
        return false;
    }

    if (typeof existing === 'string' && !existing.endsWith(APP_SHIM_SUFFIX)) {
        return false;
    }

    try {
        if (typeof existing === 'string') {
            unlinkSync(linkPath);
        }

        mkdirSync(dirname(linkPath), { recursive: true });
        symlinkSync(target, linkPath);

        return true;
    } catch (error) {
        console.error('[cli]', 'could not install the chronos command', error);

        return false;
    }
}
