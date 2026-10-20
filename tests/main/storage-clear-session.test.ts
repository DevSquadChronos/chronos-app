import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let userData = '';
const clearSigningKey = vi.fn();

vi.mock('electron', () => ({
    app: { getPath: () => userData },
    safeStorage: { isEncryptionAvailable: () => true }
}));

vi.mock('@/main/services/signing/key', () => ({
    clearSigningKey: () => clearSigningKey()
}));

const { clearSession } = await import('@/main/services/storage');

describe('clearSession', () => {
    beforeEach(() => {
        userData = mkdtempSync(join(tmpdir(), 'dtt-storage-'));
        clearSigningKey.mockReset();
    });

    afterEach(() => {
        rmSync(userData, { recursive: true, force: true });
    });

    it('clears the signing key together with the session', () => {
        writeFileSync(join(userData, 'session.dat'), Buffer.from('x'));

        clearSession();

        expect(existsSync(join(userData, 'session.dat'))).toBe(false);
        expect(clearSigningKey).toHaveBeenCalledTimes(1);
    });

    it('clears the signing key even when there is no stored session', () => {
        clearSession();

        expect(clearSigningKey).toHaveBeenCalledTimes(1);
    });
});
