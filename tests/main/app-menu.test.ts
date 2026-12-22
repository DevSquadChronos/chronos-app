import type { MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Language } from '@/contracts/language';

const setApplicationMenu = vi.fn();
const buildFromTemplate = vi.fn((template: unknown) => ({ template }));
let language: Language = 'en';

vi.mock('electron', () => ({
    app: { getName: () => 'Chronos', getPath: () => '/tmp/chronos-app-test-app-menu' },
    Menu: {
        buildFromTemplate: (template: unknown) => buildFromTemplate(template),
        setApplicationMenu: (menu: unknown) => setApplicationMenu(menu)
    }
}));

vi.mock('@/main/services/language', () => ({
    DEFAULT_LANGUAGE: 'en',
    getLanguage: () => language
}));

async function loadMenu() {
    return import('@/main/native/app-menu/menu');
}

function submenuOf(item: MenuItemConstructorOptions): MenuItemConstructorOptions[] {
    return item.submenu as MenuItemConstructorOptions[];
}

describe('app menu template (DTT-374)', () => {
    it('puts About Chronos first in the macOS app menu and keeps the standard roles', async () => {
        const { buildAppMenuTemplate } = await loadMenu();
        const showAbout = vi.fn();
        const template = buildAppMenuTemplate({
            platform: 'darwin',
            appName: 'Chronos',
            language: 'en',
            showAbout
        });
        const appMenu = template[0];

        expect(appMenu.label).toBe('Chronos');
        expect(submenuOf(appMenu)[0].label).toBe('About Chronos');

        submenuOf(appMenu)[0].click?.({} as never, undefined, {} as never);

        expect(showAbout).toHaveBeenCalledTimes(1);
        expect(submenuOf(appMenu).map((item) => item.role)).toEqual(
            expect.arrayContaining(['services', 'hide', 'hideOthers', 'unhide', 'quit'])
        );
        expect(template.map((item) => item.role).filter(Boolean)).toEqual([
            'fileMenu',
            'editMenu',
            'viewMenu',
            'windowMenu'
        ]);
    });

    it.each([['win32'], ['linux']] as const)(
        'puts About Chronos under Help on %s and keeps the standard roles',
        async (platform) => {
            const { buildAppMenuTemplate } = await loadMenu();
            const showAbout = vi.fn();
            const template = buildAppMenuTemplate({
                platform,
                appName: 'Chronos',
                language: 'en',
                showAbout
            });
            const help = template[template.length - 1];

            expect(help.label).toBe('Help');
            expect(submenuOf(help)).toHaveLength(1);
            expect(submenuOf(help)[0].label).toBe('About Chronos');

            submenuOf(help)[0].click?.({} as never, undefined, {} as never);

            expect(showAbout).toHaveBeenCalledTimes(1);
            expect(template.map((item) => item.role).filter(Boolean)).toEqual([
                'fileMenu',
                'editMenu',
                'viewMenu',
                'windowMenu'
            ]);
        }
    );

    it.each([
        ['en', 'About Chronos', 'Help'],
        ['pt', 'Sobre o Chronos', 'Ajuda'],
        ['es', 'Acerca de Chronos', 'Ayuda']
    ] as const)('translates the labels in %s', async (lang, about, help) => {
        const { buildAppMenuTemplate } = await loadMenu();
        const mac = buildAppMenuTemplate({
            platform: 'darwin',
            appName: 'Chronos',
            language: lang,
            showAbout: vi.fn()
        });
        const win = buildAppMenuTemplate({
            platform: 'win32',
            appName: 'Chronos',
            language: lang,
            showAbout: vi.fn()
        });

        expect(submenuOf(mac[0])[0].label).toBe(about);
        expect(win[win.length - 1].label).toBe(help);
    });
});

describe('app menu install (DTT-374)', () => {
    beforeEach(() => {
        vi.resetModules();
        setApplicationMenu.mockClear();
        buildFromTemplate.mockClear();
        language = 'en';
    });

    it('installs the menu with the current language', async () => {
        const { installAppMenu } = await import('@/main/native/app-menu');

        installAppMenu(vi.fn());

        expect(buildFromTemplate).toHaveBeenCalledTimes(1);
        expect(setApplicationMenu).toHaveBeenCalledTimes(1);
    });

    it('rebuilds with the new language and the same callback', async () => {
        const { installAppMenu, rebuildAppMenu } = await import('@/main/native/app-menu');
        const showAbout = vi.fn();

        installAppMenu(showAbout);
        language = 'pt';
        rebuildAppMenu();

        expect(setApplicationMenu).toHaveBeenCalledTimes(2);

        const template = buildFromTemplate.mock.calls[1][0] as MenuItemConstructorOptions[];
        const labels = JSON.stringify(template);

        expect(labels).toContain(process.platform === 'darwin' ? 'Sobre o Chronos' : 'Ajuda');
    });

    it('does nothing when rebuilt before it was installed', async () => {
        const { rebuildAppMenu } = await import('@/main/native/app-menu');

        rebuildAppMenu();

        expect(setApplicationMenu).not.toHaveBeenCalled();
    });
});
