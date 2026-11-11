import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import { WithColorScheme } from './test-utils/providers';

const THEME_STORAGE_KEY = 'chronos-dark-mode';

function mockMedia(initialDark) {
    const listeners = new Set();
    const media = {
        matches: initialDark,
        addEventListener: vi.fn((_event, listener) => listeners.add(listener)),
        removeEventListener: vi.fn((_event, listener) => listeners.delete(listener))
    };

    window.matchMedia = vi.fn(() => media);

    return {
        change(matches) {
            media.matches = matches;
            listeners.forEach((listener) => listener({ matches }));
        }
    };
}

function Probe() {
    const { preference, scheme, setPreference } = useColorScheme();

    return (
        <>
            <span data-testid="preference">{preference}</span>
            <span data-testid="scheme">{scheme}</span>
            <button type="button" onClick={() => setPreference('light')}>
                light
            </button>
            <button type="button" onClick={() => setPreference('dark')}>
                dark
            </button>
            <button type="button" onClick={() => setPreference('system')}>
                system
            </button>
            <button type="button" onClick={() => setPreference('sepia')}>
                sepia
            </button>
        </>
    );
}

function renderProbe() {
    return render(
        <WithColorScheme>
            <Probe />
        </WithColorScheme>
    );
}

function isDark() {
    return document.documentElement.classList.contains('dark');
}

describe('ColorSchemeProvider', () => {
    beforeEach(() => {
        localStorage.removeItem(THEME_STORAGE_KEY);
        document.documentElement.classList.remove('dark');
    });

    afterEach(() => {
        cleanup();
        delete window.matchMedia;
        localStorage.removeItem(THEME_STORAGE_KEY);
        document.documentElement.classList.remove('dark');
    });

    it('starts on light when nothing is stored, even on a dark system', () => {
        mockMedia(true);
        renderProbe();

        expect(screen.getByTestId('preference')).toHaveTextContent('light');
        expect(screen.getByTestId('scheme')).toHaveTextContent('light');
        expect(isDark()).toBe(false);
    });

    it('follows the system appearance once system is chosen', () => {
        const system = mockMedia(true);
        renderProbe();

        fireEvent.click(screen.getByRole('button', { name: 'system' }));

        expect(screen.getByTestId('preference')).toHaveTextContent('system');
        expect(isDark()).toBe(true);
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');

        act(() => system.change(false));

        expect(screen.getByTestId('scheme')).toHaveTextContent('light');
        expect(isDark()).toBe(false);
    });

    it.each(['light', 'dark'])('keeps %s when the system appearance changes', (value) => {
        const system = mockMedia(value === 'light');
        renderProbe();

        fireEvent.click(screen.getByRole('button', { name: value }));
        act(() => system.change(value !== 'dark'));

        expect(screen.getByTestId('scheme')).toHaveTextContent(value);
        expect(isDark()).toBe(value === 'dark');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(value);
    });

    it('ignores an unknown preference', () => {
        mockMedia(false);
        renderProbe();

        fireEvent.click(screen.getByRole('button', { name: 'dark' }));
        fireEvent.click(screen.getByRole('button', { name: 'sepia' }));

        expect(screen.getByTestId('preference')).toHaveTextContent('dark');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    });
});
