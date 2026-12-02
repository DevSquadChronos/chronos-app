import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_LANGUAGE,
    LANGUAGE_STORAGE_KEY,
    localeTag,
    readLanguagePreference,
    writeLanguagePreference
} from '@/renderer/lib/locale';

describe('locale preference', () => {
    beforeEach(() => localStorage.removeItem(LANGUAGE_STORAGE_KEY));
    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    });

    it('defaults to English when nothing is stored', () => {
        expect(readLanguagePreference()).toBe('en');
        expect(DEFAULT_LANGUAGE).toBe('en');
    });

    it('reads a stored supported language', () => {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'pt');
        expect(readLanguagePreference()).toBe('pt');

        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'es');
        expect(readLanguagePreference()).toBe('es');
    });

    it('falls back to English for an unsupported stored value', () => {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
        expect(readLanguagePreference()).toBe('en');
    });

    it('falls back to English when storage throws', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(readLanguagePreference()).toBe('en');
    });

    it('persists only supported values', () => {
        writeLanguagePreference('pt');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt');

        writeLanguagePreference('fr');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt');
    });

    it('maps a language to a BCP-47 tag', () => {
        expect(localeTag('en')).toBe('en-US');
        expect(localeTag('pt')).toBe('pt-BR');
        expect(localeTag('es')).toBe('es-ES');
        expect(localeTag('fr')).toBe('en-US');
    });
});
