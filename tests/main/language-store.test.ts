import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-language-store';
const FILE = join(DIR, 'language.json');

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

async function loadStore() {
    return import('@/main/services/language');
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
});

afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe('language store', () => {
    it('defaults to English when nothing is stored', async () => {
        expect((await loadStore()).getLanguage()).toBe('en');
    });

    it.each(['pt', 'es'] as const)(
        'persists %s and reads it back across reloads',
        async (language) => {
            const store = await loadStore();

            expect(store.setLanguage(language)).toBe(true);
            expect(store.getLanguage()).toBe(language);
            expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual({ language });

            vi.resetModules();

            expect((await loadStore()).getLanguage()).toBe(language);
        }
    );

    it('rejects an unsupported language and writes nothing', async () => {
        const store = await loadStore();

        expect(store.setLanguage('fr')).toBe(false);
        expect(store.setLanguage(42)).toBe(false);
        expect(store.getLanguage()).toBe('en');
        expect(existsSync(FILE)).toBe(false);
    });

    it('falls back to English for an unknown or corrupt stored value', async () => {
        writeFileSync(FILE, '{"language":"de"}');

        expect((await loadStore()).getLanguage()).toBe('en');

        writeFileSync(FILE, '{nope');
        vi.resetModules();

        expect((await loadStore()).getLanguage()).toBe('en');
    });

    it('does not rewrite the file when the language is unchanged', async () => {
        const store = await loadStore();

        expect(store.setLanguage('pt')).toBe(true);
        writeFileSync(FILE, '{"language":"pt","sentinel":true}');

        expect(store.setLanguage('pt')).toBe(true);
        expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual({ language: 'pt', sentinel: true });
    });

    it('guards values with isSupportedLanguage', async () => {
        const store = await loadStore();

        expect(store.isSupportedLanguage('en')).toBe(true);
        expect(store.isSupportedLanguage('pt')).toBe(true);
        expect(store.isSupportedLanguage('es')).toBe(true);
        expect(store.isSupportedLanguage('fr')).toBe(false);
        expect(store.isSupportedLanguage(null)).toBe(false);
    });
});
