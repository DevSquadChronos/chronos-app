import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from '@/contracts/language';
import type { Language } from '@/contracts/language';

export { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES };
export type { Language };

const LANGUAGE_FILE_NAME = 'language.json';

let cached: Language | null = null;

export function isSupportedLanguage(value: unknown): value is Language {
    return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

function languageFilePath(): string {
    return join(app.getPath('userData'), LANGUAGE_FILE_NAME);
}

function readFromDisk(): Language {
    try {
        const parsed: unknown = JSON.parse(readFileSync(languageFilePath(), 'utf8'));
        const value =
            parsed && typeof parsed === 'object'
                ? (parsed as { language?: unknown }).language
                : undefined;

        return isSupportedLanguage(value) ? value : DEFAULT_LANGUAGE;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            console.warn('[language] could not read the stored language', error);
        }

        return DEFAULT_LANGUAGE;
    }
}

export function getLanguage(): Language {
    if (cached === null) {
        cached = readFromDisk();
    }

    return cached;
}

export function setLanguage(value: unknown): boolean {
    if (!isSupportedLanguage(value)) {
        return false;
    }

    if (getLanguage() === value) {
        return true;
    }

    cached = value;

    try {
        writeFileSync(languageFilePath(), JSON.stringify({ language: value }));
    } catch (error) {
        console.warn('[language] could not persist the language', error);
    }

    return true;
}
