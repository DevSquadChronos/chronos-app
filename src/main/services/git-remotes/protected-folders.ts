import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PROTECTED_FOLDER } from '@/contracts/git-remotes';
import type { ProtectedFolder } from '@/contracts/git-remotes';

type Listener = (folders: ProtectedFolder[]) => void;

const FOLDER_ORDER: readonly ProtectedFolder[] = [
    PROTECTED_FOLDER.DOCUMENTS,
    PROTECTED_FOLDER.DESKTOP,
    PROTECTED_FOLDER.DOWNLOADS
];

const FOLDER_NAME: Record<ProtectedFolder, string> = {
    [PROTECTED_FOLDER.DOCUMENTS]: 'Documents',
    [PROTECTED_FOLDER.DESKTOP]: 'Desktop',
    [PROTECTED_FOLDER.DOWNLOADS]: 'Downloads'
};

const denied = new Set<ProtectedFolder>();
const listeners = new Set<Listener>();

export function protectedFolderPath(home: string, folder: ProtectedFolder): string {
    return join(home, FOLDER_NAME[folder]);
}

function isPermissionDenied(error: unknown): boolean {
    return (error as NodeJS.ErrnoException | null)?.code === 'EPERM';
}

async function isDenied(path: string): Promise<boolean> {
    try {
        await readdir(path);

        return false;
    } catch (error) {
        return isPermissionDenied(error);
    }
}

function notify(): void {
    const folders = getUnmonitoredFolders();

    for (const listener of listeners) {
        listener(folders);
    }
}

function replaceDenied(next: Set<ProtectedFolder>): void {
    const changed = next.size !== denied.size || [...next].some((folder) => !denied.has(folder));

    if (!changed) {
        return;
    }

    denied.clear();

    for (const folder of next) {
        denied.add(folder);
    }

    notify();
}

export async function probeProtectedFolders(home: string): Promise<void> {
    const next = new Set<ProtectedFolder>();

    for (const folder of FOLDER_ORDER) {
        if (await isDenied(protectedFolderPath(home, folder))) {
            next.add(folder);
        }
    }

    replaceDenied(next);
}

export function noteReadDenied(home: string, filePath: string): void {
    const folder = FOLDER_ORDER.find((candidate) =>
        filePath.startsWith(`${protectedFolderPath(home, candidate)}/`)
    );

    if (!folder || denied.has(folder)) {
        return;
    }

    denied.add(folder);
    notify();
}

export async function reprobeDenied(home: string): Promise<string[]> {
    const granted: ProtectedFolder[] = [];

    for (const folder of FOLDER_ORDER) {
        if (denied.has(folder) && !(await isDenied(protectedFolderPath(home, folder)))) {
            granted.push(folder);
        }
    }

    if (granted.length === 0) {
        return [];
    }

    replaceDenied(new Set([...denied].filter((folder) => !granted.includes(folder))));

    return granted.map((folder) => protectedFolderPath(home, folder));
}

export function getUnmonitoredFolders(): ProtectedFolder[] {
    return FOLDER_ORDER.filter((folder) => denied.has(folder));
}

export function deniedFolderPaths(home: string): string[] {
    return getUnmonitoredFolders().map((folder) => protectedFolderPath(home, folder));
}

export function onUnmonitoredFoldersChanged(listener: Listener): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export function resetProtectedFolders(): void {
    if (denied.size === 0) {
        return;
    }

    denied.clear();
    notify();
}
