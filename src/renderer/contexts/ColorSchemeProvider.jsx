import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
    THEME_PREFERENCES,
    prefersDark,
    readThemePreference,
    writeThemePreference
} from '@/renderer/lib/color-scheme';

export function useColorSchemeState() {
    const [preference, setPreferenceState] = useState(readThemePreference);
    const [systemDark, setSystemDark] = useState(prefersDark);

    const scheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

    useEffect(() => {
        document.documentElement.classList.toggle('dark', scheme === 'dark');
    }, [scheme]);

    useEffect(() => {
        let media;

        try {
            media = window.matchMedia?.('(prefers-color-scheme: dark)');
        } catch {
            media = null;
        }

        if (!media) {
            return;
        }

        const handleChange = (event) => setSystemDark(event.matches);

        media.addEventListener('change', handleChange);

        return () => media.removeEventListener('change', handleChange);
    }, []);

    const setPreference = useCallback((value) => {
        if (!THEME_PREFERENCES.includes(value)) {
            return;
        }

        writeThemePreference(value);
        setPreferenceState(value);
    }, []);

    return { preference, scheme, systemDark, setPreference };
}

export const ColorSchemeContext = createContext(null);

export const ColorSchemeProvider = ColorSchemeContext.Provider;

export const useColorScheme = () => useContext(ColorSchemeContext);
