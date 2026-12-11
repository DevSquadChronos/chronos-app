import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, safeStorage } from 'electron';
import type { SignInMethod } from '@/contracts/auth';
import { clearSigningKey } from '@/main/services/signing/key';
import type { Session } from '@/main/types/models';

const SESSION_FILE_NAME = 'session.dat';
const SIGN_IN_METHODS: readonly SignInMethod[] = ['chronos', 'password', 'google'];

function sessionFilePath(): string {
    return join(app.getPath('userData'), SESSION_FILE_NAME);
}

function isValidSession(value: unknown): value is Session {
    if (!value || typeof value !== 'object') {
        return false;
    }

    const candidate = value as Partial<Session>;

    return (
        typeof candidate.token === 'string' &&
        candidate.token.length > 0 &&
        typeof candidate.userId === 'string' &&
        typeof candidate.email === 'string' &&
        SIGN_IN_METHODS.includes(candidate.signInMethod as SignInMethod) &&
        typeof candidate.createdAt === 'string'
    );
}

export function readSession(): Session | null {
    const filePath = sessionFilePath();

    if (!existsSync(filePath) || !safeStorage.isEncryptionAvailable()) {
        return null;
    }

    try {
        const encrypted = readFileSync(filePath);
        const decrypted = safeStorage.decryptString(encrypted);
        const parsed: unknown = JSON.parse(decrypted);

        return isValidSession(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function writeSession(session: Session): boolean {
    if (!safeStorage.isEncryptionAvailable()) {
        return false;
    }

    const encrypted = safeStorage.encryptString(JSON.stringify(session));
    writeFileSync(sessionFilePath(), encrypted);

    return true;
}

export function clearSession(): void {
    const filePath = sessionFilePath();

    if (existsSync(filePath)) {
        try {
            unlinkSync(filePath);
        } catch {
            //
        }
    }

    clearSigningKey();
}
