import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    THEME_PREFERENCES,
    THEME_STORAGE_KEY,
    readThemePreference,
    resolveDark,
    writeThemePreference
} from '@/renderer/lib/color-scheme';

function memoryStorage() {
    const store = new Map();

    return {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
}

function mockSystemDark(matches) {
    window.matchMedia = vi.fn(() => ({ matches }));
}

describe('color scheme preference', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', memoryStorage());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        delete window.matchMedia;
    });

    it('lists light, dark and system', () => {
        expect(THEME_PREFERENCES).toEqual(['light', 'dark', 'system']);
    });

    it.each(['light', 'dark', 'system'])('reads the stored %s preference', (value) => {
        localStorage.setItem(THEME_STORAGE_KEY, value);

        expect(readThemePreference()).toBe(value);
    });

    it('reads light when nothing is stored', () => {
        expect(readThemePreference()).toBe('light');
    });

    it('reads light for an unknown stored value', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'sepia');

        expect(readThemePreference()).toBe('light');
    });

    it('reads light when storage throws', () => {
        vi.stubGlobal('localStorage', {
            getItem: () => {
                throw new Error('blocked');
            }
        });

        expect(readThemePreference()).toBe('light');
    });

    it('stores a known preference', () => {
        writeThemePreference('system');

        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    });

    it('ignores an unknown preference', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');

        writeThemePreference('sepia');

        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    });

    it.each([
        ['light', false, false],
        ['light', true, false],
        ['dark', false, true],
        ['dark', true, true],
        ['system', false, false],
        ['system', true, true]
    ])('resolves %s on a system dark=%s to dark=%s', (preference, systemDark, expected) => {
        mockSystemDark(systemDark);

        expect(resolveDark(preference)).toBe(expected);
    });

    it('resolves system to light when the system appearance is unavailable', () => {
        expect(resolveDark('system')).toBe(false);
    });

    it('resolves the stored preference by default', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'system');
        mockSystemDark(true);

        expect(resolveDark()).toBe(true);
    });

    it('resolves light by default when nothing is stored, even on a dark system', () => {
        mockSystemDark(true);

        expect(resolveDark()).toBe(false);
    });
});
