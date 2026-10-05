import { beforeEach, describe, expect, it, vi } from 'vitest';

const createFromPath = vi.fn((path: string) => ({ path, setTemplateImage: vi.fn() }));
const theme = { shouldUseDarkColors: true };

vi.mock('electron', () => ({
    nativeImage: { createFromPath: (path: string) => createFromPath(path) },
    nativeTheme: theme
}));

async function load() {
    vi.resetModules();
    return import('@/main/native/tray/icons');
}

describe('tray logo icon', () => {
    beforeEach(() => {
        createFromPath.mockClear();
        theme.shouldUseDarkColors = true;
    });

    it('uses the white logo on a dark menu bar', async () => {
        const { getLogoIcon } = await load();

        expect((getLogoIcon() as unknown as { path: string }).path).toMatch(
            /tray[\\/]logo-for-dark-bar\.png$/
        );
    });

    it('uses the dark logo on a light menu bar', async () => {
        theme.shouldUseDarkColors = false;
        const { getLogoIcon } = await load();

        expect((getLogoIcon() as unknown as { path: string }).path).toMatch(
            /tray[\\/]logo-for-light-bar\.png$/
        );
    });

    it('keeps the colors as drawn instead of treating the logo as a template image', async () => {
        const { getLogoIcon } = await load();

        const image = getLogoIcon() as unknown as { setTemplateImage: ReturnType<typeof vi.fn> };

        expect(image.setTemplateImage).not.toHaveBeenCalled();
    });

    it('loads each variant once and follows the appearance when it changes', async () => {
        const { getLogoIcon } = await load();

        const dark = getLogoIcon();
        expect(getLogoIcon()).toBe(dark);

        theme.shouldUseDarkColors = false;
        const light = getLogoIcon();

        expect(light).not.toBe(dark);

        theme.shouldUseDarkColors = true;
        expect(getLogoIcon()).toBe(dark);
        expect(createFromPath).toHaveBeenCalledTimes(2);
    });
});
