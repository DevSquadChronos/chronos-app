import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemeSwitcher from '@/renderer/components/theme/ThemeSwitcher';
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

function renderSwitcher() {
    return render(
        <WithColorScheme>
            <ThemeSwitcher />
        </WithColorScheme>
    );
}

function options() {
    return screen.getAllByRole('radio');
}

function option(name) {
    return screen.getByRole('radio', { name });
}

function isDark() {
    return document.documentElement.classList.contains('dark');
}

describe('ThemeSwitcher', () => {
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

    it('offers Light, Dark and System in a Theme group', () => {
        mockMedia(false);
        renderSwitcher();

        expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
        expect(options().map((item) => item.getAttribute('aria-label'))).toEqual([
            'Light',
            'Dark',
            'System (light)'
        ]);
    });

    it('applies the system appearance when System is picked', () => {
        mockMedia(true);
        renderSwitcher();

        fireEvent.click(option('System (dark)'));

        expect(option('System (dark)')).toHaveAttribute('aria-checked', 'true');
        expect(isDark()).toBe(true);
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    });

    it('updates the System label and theme when the system appearance changes', () => {
        const system = mockMedia(false);
        renderSwitcher();

        fireEvent.click(option('System (light)'));
        act(() => system.change(true));

        expect(option('System (dark)')).toHaveAttribute('title', 'System (dark)');
        expect(isDark()).toBe(true);
    });

    it.each([
        ['light', 'Light', false],
        ['dark', 'Dark', true],
        ['system', 'System (dark)', true]
    ])('restores the stored %s choice on start', (stored, name, dark) => {
        localStorage.setItem(THEME_STORAGE_KEY, stored);
        mockMedia(true);
        renderSwitcher();

        expect(option(name)).toHaveAttribute('aria-checked', 'true');
        expect(isDark()).toBe(dark);
    });

    it('starts on Light when nothing is stored, even on a dark system', () => {
        mockMedia(true);
        renderSwitcher();

        expect(option('Light')).toHaveAttribute('aria-checked', 'true');
        expect(isDark()).toBe(false);
    });

    it('moves between options with the arrow keys and selects with the keyboard', async () => {
        mockMedia(false);
        renderSwitcher();

        act(() => option('Light').focus());
        fireEvent.keyDown(option('Light'), { key: 'ArrowRight' });

        await waitFor(() => expect(option('Dark')).toHaveFocus());

        fireEvent.keyDown(option('Dark'), { key: 'ArrowLeft' });

        await waitFor(() => expect(option('Light')).toHaveFocus());

        fireEvent.keyDown(option('Light'), { key: 'ArrowLeft' });

        await waitFor(() => expect(option('System (light)')).toHaveFocus());
        fireEvent.click(document.activeElement);

        expect(option('System (light)')).toHaveAttribute('aria-checked', 'true');
    });

    it('keeps the active option when it is clicked again', () => {
        mockMedia(false);
        renderSwitcher();

        fireEvent.click(option('Dark'));
        fireEvent.click(option('Dark'));

        expect(option('Dark')).toHaveAttribute('aria-checked', 'true');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    });
});
