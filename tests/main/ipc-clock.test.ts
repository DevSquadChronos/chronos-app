import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordServerDate, resetClock } from '@/main/services/clock';

vi.mock('electron', () => ({}));

type Handler = (event: unknown) => unknown;

const HEADER = 'Fri, 13 Nov 2026 12:00:00 GMT';
const HEADER_MS = Date.UTC(2026, 10, 13, 12, 0, 0);
const OS_MS = Date.UTC(2026, 10, 13, 9, 0, 0);

const popupFrame = {};
const popupContents = { mainFrame: popupFrame, isDestroyed: () => false, send: vi.fn() };
const mainContents = { send: vi.fn() };
const mainWindow = { webContents: mainContents, isDestroyed: () => false };

let mono = 0;
let unsubscribe: (() => void) | null = null;

async function register(popup: unknown = popupContents) {
    const { registerClockHandlers } = await import('@/main/ipc/clock');
    const handlers: Record<string, Handler> = {};
    const ipc = {
        handle: vi.fn((channel: string, handler: Handler) => {
            handlers[channel] = handler;
        })
    };

    unsubscribe = registerClockHandlers(ipc as never, {
        getMainWindow: () => mainWindow as never,
        getPopupWebContents: () => popup as never
    });

    return handlers;
}

describe('clock IPC', () => {
    beforeEach(() => {
        resetClock();
        mono = 10_000;
        vi.spyOn(performance, 'now').mockImplementation(() => mono);
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(OS_MS);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mainContents.send.mockClear();
        popupContents.send.mockClear();
    });

    afterEach(() => {
        unsubscribe?.();
        unsubscribe = null;
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('answers the main window with trusted time, not the OS clock', async () => {
        const handlers = await register();
        recordServerDate(HEADER, mono, mono);
        mono += 5_000;

        const result = handlers['clock:get-now']({ sender: mainContents });

        expect(result).toEqual({ nowMs: HEADER_MS + 5_000, verified: true });
    });

    it('answers the tray popup main frame', async () => {
        const handlers = await register();

        const result = handlers['clock:get-now']({
            sender: popupContents,
            senderFrame: popupFrame
        });

        expect(result).toEqual({ nowMs: OS_MS, verified: false });
    });

    it('rejects foreign senders and popup subframes', async () => {
        const handlers = await register();

        expect(() => handlers['clock:get-now']({ sender: {} })).toThrow('unauthorized');
        expect(() => handlers['clock:get-now']({ sender: popupContents, senderFrame: {} })).toThrow(
            'unauthorized'
        );
    });

    it('rejects the popup once it is gone', async () => {
        const handlers = await register(null);

        expect(() =>
            handlers['clock:get-now']({ sender: popupContents, senderFrame: popupFrame })
        ).toThrow('unauthorized');
    });

    it('pushes clock:on-changed to both windows when the anchor moves materially', async () => {
        await register();

        recordServerDate(HEADER, mono, mono);

        expect(mainContents.send).toHaveBeenCalledWith('clock:on-changed');
        expect(popupContents.send).toHaveBeenCalledWith('clock:on-changed');

        mainContents.send.mockClear();
        popupContents.send.mockClear();
        mono += 60_000;
        recordServerDate('Fri, 13 Nov 2026 12:01:00 GMT', mono, mono);

        expect(mainContents.send).not.toHaveBeenCalled();

        mono += 1_000;
        recordServerDate('Fri, 13 Nov 2026 12:10:00 GMT', mono, mono);

        expect(mainContents.send).toHaveBeenCalledWith('clock:on-changed');
        expect(popupContents.send).toHaveBeenCalledWith('clock:on-changed');
    });

    it('stops pushing after unsubscribe', async () => {
        await register();
        unsubscribe?.();
        unsubscribe = null;

        recordServerDate(HEADER, mono, mono);

        expect(mainContents.send).not.toHaveBeenCalled();
    });
});
