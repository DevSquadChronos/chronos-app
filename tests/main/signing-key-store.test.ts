import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let userData = '';
const safeStorage = {
    isEncryptionAvailable: vi.fn(),
    encryptString: vi.fn((value: string) =>
        Buffer.from(`enc:${value}`.split('').reverse().join(''))
    ),
    decryptString: vi.fn((value: Buffer) =>
        value.toString().split('').reverse().join('').replace(/^enc:/, '')
    ),
    getSelectedStorageBackend: vi.fn()
};

vi.mock('electron', () => ({
    app: { getPath: () => userData },
    safeStorage
}));

const { deleteSigningKey, isSigningKeyStorageAvailable, readSigningKey, writeSigningKey } =
    await import('@/main/services/signing/key-store');

const KEY = { keyId: 'key-1', key: 'c2VjcmV0LWtleQ==' };
const originalPlatform = process.platform;

function setPlatform(platform: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', { value: platform });
}

describe('signing key store', () => {
    beforeEach(() => {
        userData = mkdtempSync(join(tmpdir(), 'dtt-signing-'));
        safeStorage.isEncryptionAvailable.mockReturnValue(true);
        safeStorage.getSelectedStorageBackend.mockReturnValue('unknown');
    });

    afterEach(() => {
        setPlatform(originalPlatform);
        rmSync(userData, { recursive: true, force: true });
    });

    it('writes the key encrypted and reads it back', () => {
        expect(writeSigningKey(KEY)).toBe(true);
        expect(readSigningKey()).toEqual(KEY);
    });

    it('never writes the key in plain text', () => {
        writeSigningKey(KEY);

        const stored = readFileSync(join(userData, 'signing-key.dat')).toString();

        expect(stored).not.toContain(KEY.key);
        expect(stored).not.toContain(KEY.keyId);
    });

    it('refuses to write when encryption is unavailable and leaves nothing on disk', () => {
        safeStorage.isEncryptionAvailable.mockReturnValue(false);

        expect(writeSigningKey(KEY)).toBe(false);
        expect(existsSync(join(userData, 'signing-key.dat'))).toBe(false);
        expect(isSigningKeyStorageAvailable()).toBe(false);
    });

    it('treats the linux basic_text backend as unavailable', () => {
        setPlatform('linux');
        safeStorage.getSelectedStorageBackend.mockReturnValue('basic_text');

        expect(isSigningKeyStorageAvailable()).toBe(false);
        expect(writeSigningKey(KEY)).toBe(false);
        expect(existsSync(join(userData, 'signing-key.dat'))).toBe(false);
    });

    it('accepts a linux keyring backend', () => {
        setPlatform('linux');
        safeStorage.getSelectedStorageBackend.mockReturnValue('gnome_libsecret');

        expect(isSigningKeyStorageAvailable()).toBe(true);
    });

    it('reads nothing when encryption is unavailable', () => {
        writeSigningKey(KEY);
        safeStorage.isEncryptionAvailable.mockReturnValue(false);

        expect(readSigningKey()).toBeNull();
    });

    it('reads nothing when no file exists', () => {
        expect(readSigningKey()).toBeNull();
    });

    it('reads nothing from a corrupt file', () => {
        writeFileSync(join(userData, 'signing-key.dat'), Buffer.from('garbage'));

        expect(readSigningKey()).toBeNull();
    });

    it('reads nothing from a file whose content has the wrong shape', () => {
        writeFileSync(
            join(userData, 'signing-key.dat'),
            safeStorage.encryptString(JSON.stringify({ keyId: 'key-1' }))
        );

        expect(readSigningKey()).toBeNull();
    });

    it('deletes the file', () => {
        writeSigningKey(KEY);

        deleteSigningKey();

        expect(existsSync(join(userData, 'signing-key.dat'))).toBe(false);
        expect(readSigningKey()).toBeNull();
    });

    it('delete is a no-op without a file', () => {
        expect(() => deleteSigningKey()).not.toThrow();
    });
});
