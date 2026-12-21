import { beforeEach, describe, expect, it, vi } from 'vitest';

const setLanguage = vi.fn();
const refreshTrayTitle = vi.fn();
const rebuildAppMenu = vi.fn();
const syncLanguage = vi.fn();

vi.mock('@/main/services/language', () => ({
    setLanguage: (value: unknown) => setLanguage(value)
}));
vi.mock('@/main/native/tray', () => ({ refreshTrayTitle: () => refreshTrayTitle() }));
vi.mock('@/main/native/app-menu', () => ({ rebuildAppMenu: () => rebuildAppMenu() }));
vi.mock('@/main/services/language-sync', () => ({ syncLanguage: () => syncLanguage() }));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const contents = {};
const window = { isDestroyed: () => false, webContents: contents };

async function register() {
    const { registerLanguageHandlers } = await import('@/main/ipc/language');
    const handlers: Record<string, Handler> = {};

    registerLanguageHandlers(
        {
            handle: vi.fn((channel: string, handler: Handler) => {
                handlers[channel] = handler;
            })
        } as never,
        () => window as never
    );

    return handlers;
}

describe('language IPC (DTT-374)', () => {
    beforeEach(() => {
        vi.resetModules();

        for (const fn of [setLanguage, refreshTrayTitle, rebuildAppMenu, syncLanguage]) {
            fn.mockReset();
        }
    });

    it('rebuilds the app menu when the language changed', async () => {
        setLanguage.mockReturnValue(true);

        const handlers = await register();

        await expect(handlers['language:set']({ sender: contents }, 'pt')).resolves.toBe(true);
        expect(rebuildAppMenu).toHaveBeenCalledTimes(1);
        expect(refreshTrayTitle).toHaveBeenCalledTimes(1);
    });

    it('does not rebuild the menu for a rejected value or a foreign sender', async () => {
        setLanguage.mockReturnValue(false);

        const handlers = await register();

        await handlers['language:set']({ sender: contents }, 'xx');
        await handlers['language:set']({ sender: {} }, 'pt');

        expect(rebuildAppMenu).not.toHaveBeenCalled();
    });
});
