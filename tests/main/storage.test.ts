import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA = '/tmp/dtt-app-test-storage';

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(USER_DATA) },
    safeStorage: {
        isEncryptionAvailable: vi.fn().mockReturnValue(true),
        encryptString: (value: string) => Buffer.from(value, 'utf8'),
        decryptString: (value: Buffer) => value.toString('utf8')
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
        mkdirSync(USER_DATA, { recursive: true });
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
});
