import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LANGUAGE_STORAGE_KEY = 'chronos-language';

describe('i18n seed', () => {
    beforeEach(() => {
        vi.resetModules();
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    });

    afterEach(() => {
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    });

    it('initializes with the stored language', async () => {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'pt');
        const { default: i18n } = await import('@/renderer/lib/i18n');
        expect(i18n.language).toBe('pt');
    });

    it('initializes to English when nothing is stored', async () => {
        const { default: i18n } = await import('@/renderer/lib/i18n');
        expect(i18n.language).toBe('en');
    });
});
