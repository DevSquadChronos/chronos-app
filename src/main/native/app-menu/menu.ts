import type { MenuItemConstructorOptions } from 'electron';
import type { Language } from '@/contracts/language';
import { translate } from '@/main/i18n';

interface AppMenuOptions {
    platform: NodeJS.Platform;
    appName: string;
    language: Language;
    showAbout: () => void;
}

export function buildAppMenuTemplate({
    platform,
    appName,
    language,
    showAbout
}: AppMenuOptions): MenuItemConstructorOptions[] {
    const aboutItem: MenuItemConstructorOptions = {
        label: translate(language, 'About Chronos'),
        click: () => showAbout()
    };

    if (platform === 'darwin') {
        return [
            {
                label: appName,
                submenu: [
                    aboutItem,
                    { type: 'separator' },
                    { role: 'services' },
                    { type: 'separator' },
                    { role: 'hide' },
                    { role: 'hideOthers' },
                    { role: 'unhide' },
                    { type: 'separator' },
                    { role: 'quit' }
                ]
            },
            { role: 'fileMenu' },
            { role: 'editMenu' },
            { role: 'viewMenu' },
            { role: 'windowMenu' }
        ];
    }

    return [
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' },
        { label: translate(language, 'Help'), submenu: [aboutItem] }
    ];
}
