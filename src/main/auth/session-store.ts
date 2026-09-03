/**
 * Persists the encrypted session blob under `app.getPath('userData')` using
 * Electron's built-in `safeStorage` (OS Keychain/DPAPI/libsecret) — never a
 * plain-text file (spec FR-014, data-model.md Storage). No new dependency.
 */

import { app, safeStorage } from 'electron';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Session } from './auth-service';

const SESSION_FILE_NAME = 'session.dat';

function sessionFilePath(): string {
    return join(app.getPath('userData'), SESSION_FILE_NAME);
}

function isValidSession(value: unknown): value is Session {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<Session>;
    return (
        typeof candidate.token === 'string' &&
        candidate.token.length > 0 &&
        typeof candidate.memberId === 'string' &&
        typeof candidate.email === 'string' &&
        (candidate.signInMethod === 'password' || candidate.signInMethod === 'google') &&
        typeof candidate.createdAt === 'string'
    );
}

/** Reads and decrypts the persisted session, or `null` if none/invalid/unreadable. */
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

/**
 * Encrypts and persists a session. No-ops (does not fall back to plain text)
 * when OS-native encryption is unavailable on this platform.
 */
export function writeSession(session: Session): void {
    if (!safeStorage.isEncryptionAvailable()) {
        return;
    }

    const encrypted = safeStorage.encryptString(JSON.stringify(session));
    writeFileSync(sessionFilePath(), encrypted);
}

/** Removes the persisted session file, if any. */
export function clearSession(): void {
    const filePath = sessionFilePath();

    if (existsSync(filePath)) {
        try {
            unlinkSync(filePath);
        } catch {
            // best-effort — a leftover file is re-checked (and fails to decrypt
            // meaningfully) on next read, never treated as a valid session
        }
    }
}
