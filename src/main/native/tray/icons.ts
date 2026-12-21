import { resolve } from 'node:path';
import { nativeImage } from 'electron';
import type { NativeImage } from 'electron';

export const ICON_STATE = { idle: 'idle', running: 'running', paused: 'paused' } as const;
export type IconState = (typeof ICON_STATE)[keyof typeof ICON_STATE];

function loadIcon(state: IconState): NativeImage {
    const image = nativeImage.createFromPath(resolve(__dirname, 'tray', `${state}Template.png`));
    image.setTemplateImage(true);

    return image;
}

let logo: NativeImage | null = null;

export function getLogoIcon(): NativeImage {
    if (!logo) {
        logo = nativeImage.createFromPath(resolve(__dirname, 'tray', 'logo.png'));
        logo.setTemplateImage(true);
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
