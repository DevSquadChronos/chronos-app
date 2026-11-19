import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

export const SUPPORTED_LANGUAGES = ['en', 'pt', 'es'] as const;

export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'en';

const LANGUAGE_FILE_NAME = 'language.json';

let cached: Language | null = null;
const listeners = new Set<(language: Language) => void>();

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
    } catch {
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

    cached = value;

    try {
        writeFileSync(languageFilePath(), JSON.stringify({ language: value }));
    } catch {}

    for (const listener of listeners) {
        listener(value);
    }

    return true;
}

export function onLanguageChanged(listener: (language: Language) => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}
