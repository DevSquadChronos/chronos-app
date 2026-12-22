import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA = '/tmp/chronos-app-test-storage';

const safe = vi.hoisted(() => ({
    available: true,
    decrypt: (value: Buffer) => value.toString('utf8') as string
}));

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA) },
    safeStorage: {
        isEncryptionAvailable: () => safe.available,
        encryptString: (value: string) => Buffer.from(value, 'utf8'),
        decryptString: (value: Buffer) => safe.decrypt(value)
    }
}));

const SESSION = {
    token: 'token-123',
    userId: 'member-1',
    email: 'member@example.com',
    name: 'Member',
    avatar: null,
    createdAt: '2026-10-14T12:00:00.000Z'
};

describe('session storage (DTT-201)', () => {
    beforeEach(() => {
        vi.resetModules();
        rmSync(USER_DATA, { recursive: true, force: true });
        mkdirSync(USER_DATA, { recursive: true });
        safe.available = true;
        safe.decrypt = (value: Buffer) => value.toString('utf8');
    });

    afterEach(() => {
        rmSync(USER_DATA, { recursive: true, force: true });
    });

    it.each(['chronos', 'password', 'google'])(
        'reads back a session signed in with %s',
        async (signInMethod) => {
            const { readSession, writeSession } = await import('@/main/services/storage');

            writeSession({ ...SESSION, signInMethod } as never);

            expect(readSession()).toEqual({ ...SESSION, signInMethod });
        }
    );

    it('drops a session with an unknown sign-in method', async () => {
        const { readSession, writeSession } = await import('@/main/services/storage');

        writeSession({ ...SESSION, signInMethod: 'sso' } as never);

        expect(readSession()).toBeNull();
    });

    it('drops a session without a token', async () => {
        const { readSession, writeSession } = await import('@/main/services/storage');

        writeSession({ ...SESSION, token: '', signInMethod: 'chronos' } as never);

        expect(readSession()).toBeNull();
    });

    it('drops a stored value that is not an object', async () => {
        const { readSession } = await import('@/main/services/storage');

        writeFileSync(join(USER_DATA, 'session.dat'), Buffer.from('null'));

        expect(readSession()).toBeNull();
    });

    it('drops a stored value that is not valid JSON', async () => {
        const { readSession } = await import('@/main/services/storage');

        writeFileSync(join(USER_DATA, 'session.dat'), Buffer.from('{not json'));

        expect(readSession()).toBeNull();
    });

    it('returns null when the stored session cannot be decrypted', async () => {
        const { readSession, writeSession } = await import('@/main/services/storage');
        writeSession({ ...SESSION, signInMethod: 'chronos' } as never);
        safe.decrypt = () => {
            throw new Error('decrypt failed');
        };

        expect(readSession()).toBeNull();
    });

    it('returns null without reading when secure storage is unavailable', async () => {
        const { readSession, writeSession } = await import('@/main/services/storage');
        writeSession({ ...SESSION, signInMethod: 'chronos' } as never);
        safe.available = false;

        expect(readSession()).toBeNull();
    });

    it('returns null when no session file exists', async () => {
        const { readSession } = await import('@/main/services/storage');

        expect(readSession()).toBeNull();
    });

    it('does not write a session when secure storage is unavailable', async () => {
        const { writeSession } = await import('@/main/services/storage');
        safe.available = false;

        expect(writeSession({ ...SESSION, signInMethod: 'chronos' } as never)).toBe(false);
        expect(existsSync(join(USER_DATA, 'session.dat'))).toBe(false);
    });

    it('clearSession does not throw when the session file cannot be removed', async () => {
        const { clearSession } = await import('@/main/services/storage');
        mkdirSync(join(USER_DATA, 'session.dat'));

        expect(() => clearSession()).not.toThrow();
    });
});
