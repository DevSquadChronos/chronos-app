import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const popupFrame = {};
const popupContents = { mainFrame: popupFrame };
const popupEvent = { sender: popupContents, senderFrame: popupFrame };

const order: string[] = [];
const buildState = vi.fn();
const setHeight = vi.fn();
const hidePopup = vi.fn(() => order.push('hide'));
const dismissPopup = vi.fn(() => order.push('dismiss'));
const signOut = vi.fn(async () => {
    order.push('sign-out');
});
const quit = vi.fn(() => order.push('quit'));

let currentPopup: unknown = popupContents;

async function register() {
    const { registerTrayHandlers } = await import('@/main/ipc/tray');
    const handlers: Record<string, Handler> = {};

    registerTrayHandlers(
        {
            handle: (channel: string, handler: Handler) => (handlers[channel] = handler),
            removeHandler: vi.fn()
        } as never,
        {
            getPopupWebContents: () => currentPopup as never,
            buildState,
            setHeight,
            hidePopup,
            dismissPopup,
            signOut,
            quit
        }
    );

    return handlers;
}

describe('tray action IPC (DTT-191)', () => {
    beforeEach(() => {
        vi.resetModules();
        order.length = 0;
        for (const fn of [buildState, setHeight, hidePopup, dismissPopup, signOut, quit]) {
            fn.mockClear();
        }
        currentPopup = popupContents;
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('does not register tray:open-window', async () => {
        const handlers = await register();

        expect(handlers['tray:open-window']).toBeUndefined();
    });

    it('tray:sign-out hides the popup before running the sign-out flow', async () => {
        const handlers = await register();

        await handlers['tray:sign-out'](popupEvent);

        expect(order).toEqual(['hide', 'sign-out']);
    });

    it('tray:sign-out waits for the sign-out flow to finish', async () => {
        const handlers = await register();
        let release: () => void = () => {};
        signOut.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    release = resolve;
                })
        );

        let settled = false;
        const pending = handlers['tray:sign-out'](popupEvent).then(() => {
            settled = true;
        });
        await Promise.resolve();

        expect(settled).toBe(false);

        release();
        await pending;

        expect(settled).toBe(true);
    });

    it('tray:quit quits the app', async () => {
        const handlers = await register();

        await handlers['tray:quit'](popupEvent);

        expect(quit).toHaveBeenCalledTimes(1);
    });

    it('tray:dismiss dismisses the popup (handing the app back) and is idempotent', async () => {
        const handlers = await register();

        await handlers['tray:dismiss'](popupEvent);
        await handlers['tray:dismiss'](popupEvent);

        expect(dismissPopup).toHaveBeenCalledTimes(2);
        expect(hidePopup).not.toHaveBeenCalled();
    });

    it.each(['tray:sign-out', 'tray:quit', 'tray:dismiss'])(
        '%s rejects a sender that is not the popup',
        async (channel) => {
            const handlers = await register();

            await expect(
                handlers[channel]({ sender: { mainFrame: {} }, senderFrame: {} })
            ).rejects.toThrow('tray: unauthorized sender');

            expect(signOut).not.toHaveBeenCalled();
            expect(quit).not.toHaveBeenCalled();
            expect(hidePopup).not.toHaveBeenCalled();
            expect(dismissPopup).not.toHaveBeenCalled();
        }
    );

    it.each(['tray:sign-out', 'tray:quit', 'tray:dismiss'])(
        '%s fails closed when the popup does not exist',
        async (channel) => {
            const handlers = await register();
            currentPopup = null;

            await expect(handlers[channel](popupEvent)).rejects.toThrow(
                'tray: unauthorized sender'
            );
        }
    );
});
