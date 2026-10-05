import { nativeImage, nativeTheme } from 'electron';
import type { NativeImage } from 'electron';
import { resolve } from 'path';

export const ICON_STATE = { idle: 'idle', running: 'running', paused: 'paused' } as const;
export type IconState = (typeof ICON_STATE)[keyof typeof ICON_STATE];

function loadIcon(state: IconState): NativeImage {
    const image = nativeImage.createFromPath(resolve(__dirname, 'tray', `${state}Template.png`));
    image.setTemplateImage(true);
    return image;
}

const logoByFile = new Map<string, NativeImage>();

export function getLogoIcon(): NativeImage {
    const bar = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    const file = `logo-for-${bar}-bar.png`;
    let logo = logoByFile.get(file);

    if (!logo) {
        logo = nativeImage.createFromPath(resolve(__dirname, 'tray', file));
        logoByFile.set(file, logo);
    }

    return logo;
}

let icons: Record<IconState, NativeImage> | null = null;

export function getIcons(): Record<IconState, NativeImage> {
    if (!icons) {
        icons = {
            idle: loadIcon(ICON_STATE.idle),
            running: loadIcon(ICON_STATE.running),
            paused: loadIcon(ICON_STATE.paused)
        };
    }

    return icons;
}
