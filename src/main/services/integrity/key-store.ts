import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, safeStorage } from 'electron';
import { isSigningKeyStorageAvailable } from '@/main/services/signing/key-store';

const KEY_FILE_NAME = 'integrity-key.dat';
const KEY_BYTES = 32;
const FILE_MODE = 0o600;

function keyFilePath(): string {
    return join(app.getPath('userData'), KEY_FILE_NAME);
}

function storageAvailable(): boolean {
    try {
        return isSigningKeyStorageAvailable();
    } catch {
        return false;
    }
}

export function readIntegrityKey(): Buffer | null {
    const filePath = keyFilePath();

    if (!existsSync(filePath) || !storageAvailable()) {
        return null;
    }

    try {
        const key = Buffer.from(safeStorage.decryptString(readFileSync(filePath)), 'base64');

        return key.length === KEY_BYTES ? key : null;
    } catch {
        return null;
    }
}

export function createIntegrityKey(): Buffer | null {
    if (!storageAvailable()) {
        return null;
    }

    try {
        const key = randomBytes(KEY_BYTES);

        writeFileSync(keyFilePath(), safeStorage.encryptString(key.toString('base64')), {
            mode: FILE_MODE
        });

        return key;
    } catch (error) {
        console.error('[integrity] could not store the integrity key', error);

        return null;
    }
}
