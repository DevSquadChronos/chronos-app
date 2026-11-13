import { describe, expect, it, vi } from 'vitest';

const createFromPath = vi.fn((path: string) => ({ path, setTemplateImage: vi.fn() }));

vi.mock('electron', () => ({
    nativeImage: { createFromPath: (path: string) => createFromPath(path) }
}));

async function load() {
    vi.resetModules();

    return import('@/main/native/tray/icons');
}

describe('tray logo icon', () => {
    it('always uses the white logo', async () => {
        const { getLogoIcon } = await load();

        expect((getLogoIcon() as unknown as { path: string }).path).toMatch(/tray[\\/]logo\.png$/);
    });

    it('keeps the colors as drawn instead of treating the logo as a template image', async () => {
        const { getLogoIcon } = await load();

        const image = getLogoIcon() as unknown as { setTemplateImage: ReturnType<typeof vi.fn> };

        expect(image.setTemplateImage).not.toHaveBeenCalled();
    });

    it('loads the logo once', async () => {
        createFromPath.mockClear();
        const { getLogoIcon } = await load();

        expect(getLogoIcon()).toBe(getLogoIcon());
        expect(createFromPath).toHaveBeenCalledTimes(1);
    });
});
