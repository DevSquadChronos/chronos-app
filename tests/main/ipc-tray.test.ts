import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrayMenuState } from '@/contracts/tray';

vi.mock('electron', () => ({}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const state: TrayMenuState = {
    signedIn: true,
    status: 'running',
    organizationSlug: 'atlas',
    trackedTaskId: 1,
    tasksUnavailable: false,
    projects: []
};

const popupFrame = {};
const popupContents = { mainFrame: popupFrame };

const buildState = vi.fn();
const setHeight = vi.fn();
const setFlyouts = vi.fn();
const hidePopup = vi.fn();
const dismissPopup = vi.fn();
const signOut = vi.fn();
const quit = vi.fn();

let currentPopup: unknown = popupContents;

const popupEvent = { sender: popupContents, senderFrame: popupFrame };

async function register() {
    const { registerTrayHandlers } = await import('@/main/ipc/tray');
    const handlers: Record<string, Handler> = {};
    const ipc = {
        handle: vi.fn((channel: string, handler: Handler) => {
            handlers[channel] = handler;
        }),
        removeHandler: vi.fn()
    };

    registerTrayHandlers(ipc as never, {
        getPopupWebContents: () => currentPopup as never,
        buildState,
        setHeight,
        setFlyouts,
        hidePopup,
        dismissPopup,
        signOut,
        quit
    });

    return { handlers, ipc };
}

describe('tray IPC (DTT-191)', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const fn of [
            buildState,
            setHeight,
            setFlyouts,
            hidePopup,
            dismissPopup,
            signOut,
            quit
        ]) {
            fn.mockReset();
        }
        buildState.mockResolvedValue(state);
        currentPopup = popupContents;
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('tray:get-menu-state returns the built state for the popup', async () => {
        const { handlers } = await register();

        await expect(handlers['tray:get-menu-state'](popupEvent)).resolves.toEqual(state);
    });

    it.each([1, 280, 2000])('tray:set-height accepts %i', async (height) => {
        const { handlers } = await register();

        await handlers['tray:set-height'](popupEvent, { height });

        expect(setHeight).toHaveBeenCalledWith(height);
    });

    it.each([
        ['zero', { height: 0 }],
        ['negative', { height: -5 }],
        ['too large', { height: 2001 }],
        ['fractional', { height: 10.5 }],
        ['string', { height: '300' }],
        ['missing', {}],
        ['not an object', 300],
        ['undefined', undefined]
    ])('tray:set-height rejects %s', async (_label, payload) => {
        const { handlers } = await register();

        await expect(handlers['tray:set-height'](popupEvent, payload)).rejects.toThrow(
            'tray: invalid height'
        );
        expect(setHeight).not.toHaveBeenCalled();
    });

    it.each([0, 1, 2])('tray:set-flyouts accepts depth %i', async (depth) => {
        const { handlers } = await register();

        await handlers['tray:set-flyouts'](popupEvent, { depth });

        expect(setFlyouts).toHaveBeenCalledWith(depth);
    });

    it.each([
        ['too deep', { depth: 3 }],
        ['negative', { depth: -1 }],
        ['fractional', { depth: 1.5 }],
        ['string', { depth: '1' }],
        ['missing', {}],
        ['not an object', 1],
        ['undefined', undefined]
    ])('tray:set-flyouts rejects %s', async (_label, payload) => {
        const { handlers } = await register();

        await expect(handlers['tray:set-flyouts'](popupEvent, payload)).rejects.toThrow(
            'tray: invalid flyout depth'
        );
        expect(setFlyouts).not.toHaveBeenCalled();
    });

    describe.each(['tray:get-menu-state', 'tray:set-height', 'tray:set-flyouts'])(
        '%s sender gate',
        (channel) => {
            it('rejects a sender that is not the popup', async () => {
                const { handlers } = await register();
                const other = { sender: { mainFrame: {} }, senderFrame: {} };

                await expect(handlers[channel](other, { height: 100 })).rejects.toThrow(
                    'tray: unauthorized sender'
                );
                expect(buildState).not.toHaveBeenCalled();
                expect(setHeight).not.toHaveBeenCalled();
            });

            it('rejects when the popup does not exist', async () => {
                const { handlers } = await register();
                currentPopup = null;

                await expect(handlers[channel](popupEvent, { height: 100 })).rejects.toThrow(
                    'tray: unauthorized sender'
                );
            });

            it('rejects when senderFrame is null', async () => {
                const { handlers } = await register();

                await expect(
                    handlers[channel]({ sender: popupContents, senderFrame: null }, { height: 100 })
                ).rejects.toThrow('tray: unauthorized sender');
            });

            it('rejects a subframe of the popup', async () => {
                const { handlers } = await register();

                await expect(
                    handlers[channel]({ sender: popupContents, senderFrame: {} }, { height: 100 })
                ).rejects.toThrow('tray: unauthorized sender');
            });
        }
    );

    it('logs the rejected channel without the payload', async () => {
        const { handlers } = await register();

        await handlers['tray:set-height']({ sender: {}, senderFrame: null }, { height: 123 }).catch(
            () => {}
        );

        expect(console.error).toHaveBeenCalledWith('[tray] rejected sender for tray:set-height');
    });

    it('unregisters every tray channel it registered', async () => {
        const { registerTrayHandlers, unregisterTrayHandlers } = await import('@/main/ipc/tray');
        const handle = vi.fn();
        const removeHandler = vi.fn();
        const ipc = { handle, removeHandler } as never;

        registerTrayHandlers(ipc, {
            getPopupWebContents: () => null,
            buildState,
            setHeight,
            hidePopup,
            signOut,
            quit
        });
        unregisterTrayHandlers(ipc);

        const registered = handle.mock.calls.map((call) => call[0]).sort();
        const removed = removeHandler.mock.calls.map((call) => call[0]).sort();

        expect(removed).toEqual(registered);
    });
});
