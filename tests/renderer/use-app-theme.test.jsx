import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import useAppTheme from '@/renderer/hooks/use-app-theme';

const THEME_STORAGE_KEY = 'chronos-dark-mode';

function Probe({ refreshKey }) {
    useAppTheme(refreshKey);

    return null;
}

function memoryStorage() {
    const store = new Map();

    return {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
}

function mockMedia(initialDark) {
    const listeners = new Set();
    const media = {
        matches: initialDark,
        addEventListener: vi.fn((_event, listener) => listeners.add(listener)),
        removeEventListener: vi.fn((_event, listener) => listeners.delete(listener))
    };

    window.matchMedia = vi.fn(() => media);

    return {
        media,
        change(matches) {
            media.matches = matches;
            listeners.forEach((listener) => listener({ matches }));
        }
    };
}

function announce(key) {
    window.dispatchEvent(new StorageEvent('storage', { key }));
}

function isDark() {
    return document.documentElement.classList.contains('dark');
}

describe('useAppTheme', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', memoryStorage());
        document.documentElement.classList.remove('dark');
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        delete window.matchMedia;
        document.documentElement.classList.remove('dark');
    });

    it('uses Light when no theme is stored, even on a dark system', () => {
        const system = mockMedia(true);

        render(<Probe />);
        expect(isDark()).toBe(false);

        act(() => system.change(false));
        act(() => system.change(true));
        expect(isDark()).toBe(false);
    });

    it('applies the app theme stored as dark even when the system is light', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        mockMedia(false);

        render(<Probe />);

        expect(isDark()).toBe(true);
    });

    it('applies the app theme stored as light even when the system is dark', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'light');
        mockMedia(true);

        render(<Probe />);

        expect(isDark()).toBe(false);
    });

    it('keeps the stored app theme when the system appearance changes', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'light');
        const system = mockMedia(false);

        render(<Probe />);
        act(() => system.change(true));

        expect(isDark()).toBe(false);
    });

    it('follows the theme toggle made in another window of the app', () => {
        mockMedia(false);

        render(<Probe />);
        expect(isDark()).toBe(false);

        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        act(() => announce(THEME_STORAGE_KEY));
        expect(isDark()).toBe(true);

        localStorage.setItem(THEME_STORAGE_KEY, 'light');
        act(() => announce(THEME_STORAGE_KEY));
        expect(isDark()).toBe(false);
    });

    it('goes back to Light when the stored theme is cleared', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        mockMedia(true);

        render(<Probe />);
        expect(isDark()).toBe(true);

        localStorage.removeItem(THEME_STORAGE_KEY);
        act(() => announce(null));

        expect(isDark()).toBe(false);
    });

    it('follows the system appearance when the stored theme is system', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'system');
        const system = mockMedia(false);

        render(<Probe />);
        expect(isDark()).toBe(false);

        act(() => system.change(true));
        expect(isDark()).toBe(true);
    });

    it('follows system chosen in another window of the app', () => {
        localStorage.setItem(THEME_STORAGE_KEY, 'light');
        mockMedia(true);

        render(<Probe />);
        expect(isDark()).toBe(false);

        localStorage.setItem(THEME_STORAGE_KEY, 'system');
        act(() => announce(THEME_STORAGE_KEY));

        expect(isDark()).toBe(true);
    });

    it('ignores storage changes for other keys', () => {
        mockMedia(false);

        render(<Probe />);
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        act(() => announce('something-else'));

        expect(isDark()).toBe(false);
    });

    it('re-reads the theme when the refresh key changes', () => {
        mockMedia(false);

        const { rerender } = render(<Probe refreshKey={0} />);
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');

        rerender(<Probe refreshKey={1} />);

        expect(isDark()).toBe(true);
    });

    it('stops listening on unmount', () => {
        const system = mockMedia(false);
        const removeStorageListener = vi.spyOn(window, 'removeEventListener');

        const { unmount } = render(<Probe />);
        unmount();

        expect(system.media.removeEventListener).toHaveBeenCalled();
        expect(removeStorageListener).toHaveBeenCalledWith('storage', expect.any(Function));
    });
});
