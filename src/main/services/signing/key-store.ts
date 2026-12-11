import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, safeStorage } from 'electron';
import type { SigningKey } from '@/main/types/signing';

const KEY_FILE_NAME = 'signing-key.dat';
const PLAIN_TEXT_BACKEND = 'basic_text';

function keyFilePath(): string {
    return join(app.getPath('userData'), KEY_FILE_NAME);
}

function isSigningKey(value: unknown): value is SigningKey {
    if (!value || typeof value !== 'object') {
        return false;
    }

    const candidate = value as Partial<SigningKey>;

    return (
        typeof candidate.keyId === 'string' &&
        candidate.keyId.length > 0 &&
        typeof candidate.key === 'string' &&
        candidate.key.length > 0
    );
}

export function isSigningKeyStorageAvailable(): boolean {
    if (!safeStorage.isEncryptionAvailable()) {
        return false;
    }

    return !(
        process.platform === 'linux' &&
        safeStorage.getSelectedStorageBackend() === PLAIN_TEXT_BACKEND
    );
}

export function readSigningKey(): SigningKey | null {
    const filePath = keyFilePath();

    if (!existsSync(filePath) || !isSigningKeyStorageAvailable()) {
        return null;
    }

    try {
        const parsed: unknown = JSON.parse(safeStorage.decryptString(readFileSync(filePath)));

        return isSigningKey(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function writeSigningKey(signingKey: SigningKey): boolean {
    if (!isSigningKeyStorageAvailable()) {
        return false;
    }

    writeFileSync(keyFilePath(), safeStorage.encryptString(JSON.stringify(signingKey)));

    return true;
}

export function deleteSigningKey(): void {
    const filePath = keyFilePath();

    if (!existsSync(filePath)) {
        return;
    }

    try {
        unlinkSync(filePath);
    } catch (error) {
        console.error('[signing] could not delete the stored key', error);
    }
}
