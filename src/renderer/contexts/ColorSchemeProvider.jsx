import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { THEME_STORAGE_KEY, readStoredTheme, resolveDark } from '@/renderer/lib/color-scheme';

export function useColorSchemeState() {
    const [dark, setDark] = useState(resolveDark);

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
