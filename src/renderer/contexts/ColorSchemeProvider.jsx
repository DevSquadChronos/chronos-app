import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'chronos-dark-mode';

function readStoredTheme() {
    try {
        return localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
        return null;
    }
}

function prefersDark() {
    try {
        return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
        return false;
    }
}

function getInitialDark() {
    const stored = readStoredTheme();

    if (stored === 'dark') return true;

    if (stored === 'light') return false;

    return prefersDark();
}

export function useColorSchemeState() {
    const [dark, setDark] = useState(getInitialDark);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark);
    }, [dark]);

    useEffect(() => {
        let media;
        try {
            media = window.matchMedia?.('(prefers-color-scheme: dark)');
        } catch {
            media = null;
        }
        if (!media) return;

        const handleChange = (event) => {
            if (readStoredTheme() === null) setDark(event.matches);
        };

        media.addEventListener('change', handleChange);
        return () => media.removeEventListener('change', handleChange);
    }, []);

    const toggleScheme = useCallback(() => {
        setDark((value) => {
            const next = !value;
            try {
                localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
            } catch {}
            return next;
        });
    }, []);

    const scheme = dark ? 'dark' : 'light';

    return { scheme, toggleScheme };
}

export const ColorSchemeContext = createContext(null);

export const ColorSchemeProvider = ColorSchemeContext.Provider;

export const useColorScheme = () => useContext(ColorSchemeContext);
