import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from '@/contracts/language';

export { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES };

export const LANGUAGE_STORAGE_KEY = 'chronos-language';

const LOCALE_TAGS = {
    en: 'en-US',
    pt: 'pt-BR',
    es: 'es-ES'
};

export function readLanguagePreference() {
    try {
        const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);

        return SUPPORTED_LANGUAGES.includes(stored) ? stored : DEFAULT_LANGUAGE;
    } catch {
        return DEFAULT_LANGUAGE;
    }
}

export function writeLanguagePreference(value) {
    if (!SUPPORTED_LANGUAGES.includes(value)) {
        return;
    }

    try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, value);
    } catch {}
}

export function localeTag(language = readLanguagePreference()) {
    return LOCALE_TAGS[language] ?? LOCALE_TAGS[DEFAULT_LANGUAGE];
}
