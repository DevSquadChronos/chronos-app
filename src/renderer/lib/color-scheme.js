export const THEME_STORAGE_KEY = 'chronos-dark-mode';

export const THEME_PREFERENCES = ['light', 'dark', 'system'];

export function readThemePreference() {
    try {
        const stored = localStorage.getItem(THEME_STORAGE_KEY);

        return THEME_PREFERENCES.includes(stored) ? stored : 'light';
    } catch {
        return 'light';
    }
}

export function writeThemePreference(value) {
    if (!THEME_PREFERENCES.includes(value)) {
        return;
    }

    try {
        localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {}
}

export function prefersDark() {
    try {
        return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
        return false;
    }
}

export function resolveDark(preference = readThemePreference()) {
    if (preference === 'system') {
        return prefersDark();
    }

    return preference === 'dark';
}
