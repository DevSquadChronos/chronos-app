import { Menu } from 'electron';
import { APP_NAME } from '@/main/constants/app';
import { getLanguage } from '@/main/services/language';
import { buildAppMenuTemplate } from './menu';

let showAboutCallback: (() => void) | null = null;

export function rebuildAppMenu(): void {
    if (showAboutCallback === null) {
        return;
    }

    Menu.setApplicationMenu(
        Menu.buildFromTemplate(
            buildAppMenuTemplate({
                platform: process.platform,
                appName: APP_NAME,
                language: getLanguage(),
                showAbout: showAboutCallback
            })
        )
    );
}

export function installAppMenu(showAbout: () => void): void {
    showAboutCallback = showAbout;
    rebuildAppMenu();
}
