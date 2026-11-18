import { lstat, readdir, realpath } from 'node:fs/promises';
import { posix } from 'node:path';
import type { UsbFileEntry, UsbSnapshot } from '@/main/types/usb';

export interface ScanOptions {
    signal?: AbortSignal;
    maxEntries?: number;
    budgetMs?: number;
    allowedRoot?: string;
}

const DEFAULT_MAX_ENTRIES = 10_000;
const DEFAULT_BUDGET_MS = 30_000;
const VOLUMES_ROOT = '/Volumes/';
const MAX_NAME_BYTES = 255;
const MAX_PARENT_PATH_LENGTH = 4096;
const ROOT_METADATA_FOLDERS: ReadonlySet<string> = new Set([
    '.Spotlight-V100',
    '.fseventsd',
    '.Trashes',
    '.TemporaryItems',
    '.DocumentRevisions-V100'
]);

const EMPTY_SNAPSHOT: UsbSnapshot = { entries: [], truncated: false };

function errorCode(error: unknown): string {
    return (error as NodeJS.ErrnoException)?.code ?? 'unknown';
}

async function resolveVolumeRoot(volumePath: string, allowedRoot: string): Promise<string | null> {
    try {
        const resolved = await realpath(volumePath);

        return resolved.startsWith(allowedRoot) && resolved.length > allowedRoot.length
            ? resolved
            : null;
    } catch (error) {
        console.error('[usb] volume path unavailable for snapshot', errorCode(error));

        return null;
    }
}

async function fileSize(path: string): Promise<number | null> {
    try {
        return (await lstat(path)).size;
    } catch {
        return null;
    }
}

export async function scanVolume(
    volumePath: string,
    options: ScanOptions = {}
): Promise<UsbSnapshot> {
    const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    const deadline = Date.now() + (options.budgetMs ?? DEFAULT_BUDGET_MS);
    const volumeRoot = await resolveVolumeRoot(volumePath, options.allowedRoot ?? VOLUMES_ROOT);

    if (!volumeRoot) {
        console.error('[usb] refusing to snapshot a path outside the volumes root');

        return EMPTY_SNAPSHOT;
    }

    const entries: UsbFileEntry[] = [];
    const pending: string[] = ['/'];
    let skippedOversized = false;

    while (pending.length > 0) {
        if (options.signal?.aborted || Date.now() > deadline) {
            return { entries, truncated: true };
        }

        const parentPath = pending.shift()!;
        const absoluteParent = posix.join(volumeRoot, parentPath);
        let children;

        try {
            children = await readdir(absoluteParent, { withFileTypes: true });
        } catch (error) {
            console.error('[usb] skipping unreadable folder', errorCode(error));
            continue;
        }

        children.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

        for (const child of children) {
            if (parentPath === '/' && ROOT_METADATA_FOLDERS.has(child.name)) {
                continue;
            }

            if (entries.length >= maxEntries) {
                return { entries, truncated: true };
            }

            if (
                Buffer.byteLength(child.name) > MAX_NAME_BYTES ||
                parentPath.length > MAX_PARENT_PATH_LENGTH
            ) {
                skippedOversized = true;
                continue;
            }

            if (child.isDirectory()) {
                entries.push({ parentPath, name: child.name, isDirectory: true, sizeBytes: null });
                pending.push(posix.join(parentPath, child.name));
                continue;
            }

            entries.push({
                parentPath,
                name: child.name,
                isDirectory: false,
                sizeBytes: child.isFile()
                    ? await fileSize(posix.join(absoluteParent, child.name))
                    : null
            });
        }
    }

    return { entries, truncated: skippedOversized };
}
