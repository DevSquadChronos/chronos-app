export const THEME_STORAGE_KEY = 'chronos-dark-mode';

export function readStoredTheme() {
    try {
        return localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
        return null;
    }
}

export function prefersDark() {
    try {
        return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
        return false;
    }
}

export function resolveDark() {
    const stored = readStoredTheme();

    if (stored === 'dark') return true;

    if (stored === 'light') return false;

    return prefersDark();
}
