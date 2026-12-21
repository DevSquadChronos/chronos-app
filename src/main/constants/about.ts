export const ABOUT_CARD_WIDTH = 380;
export const ABOUT_SHADOW_INSET = 24;
export const ABOUT_WINDOW_WIDTH = ABOUT_CARD_WIDTH + 2 * ABOUT_SHADOW_INSET;
export const ABOUT_INITIAL_HEIGHT = 480;
export const ABOUT_MIN_HEIGHT = 1;
export const ABOUT_MAX_HEIGHT = 2000;

export function repositoryUrl(): string | null {
    const value = process.env.CHRONOS_REPOSITORY_URL;

    if (!value) {
        return null;
    }

    try {
        const url = new URL(value);

        return url.protocol === 'https:' && url.hostname === 'github.com' ? value : null;
    } catch {
        return null;
    }
}

export function licenseUrl(): string | null {
    const repository = repositoryUrl();

    return repository === null ? null : `${repository}/blob/HEAD/LICENSE`;
}
