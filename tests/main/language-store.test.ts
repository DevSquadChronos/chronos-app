import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/dtt-app-test-language-store';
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

    it('persists a supported language and reads it back across reloads', async () => {
        const store = await loadStore();

        expect(store.setLanguage('pt')).toBe(true);
        expect(store.getLanguage()).toBe('pt');
        expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual({ language: 'pt' });

        vi.resetModules();

        expect((await loadStore()).getLanguage()).toBe('pt');
    });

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

    it('notifies listeners until they unsubscribe', async () => {
        const store = await loadStore();
        const seen: string[] = [];
        const off = store.onLanguageChanged((language) => seen.push(language));

        store.setLanguage('pt');
        off();
        store.setLanguage('en');

        expect(seen).toEqual(['pt']);
    });

    it('guards values with isSupportedLanguage', async () => {
        const store = await loadStore();

        expect(store.isSupportedLanguage('en')).toBe(true);
        expect(store.isSupportedLanguage('pt')).toBe(true);
        expect(store.isSupportedLanguage('es')).toBe(false);
        expect(store.isSupportedLanguage(null)).toBe(false);
    });
});
