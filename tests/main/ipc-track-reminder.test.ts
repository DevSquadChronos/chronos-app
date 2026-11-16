import { beforeEach, describe, expect, it, vi } from 'vitest';

const isTrackReminderEnabled = vi.fn();
const setTrackReminderEnabled = vi.fn();
const onTrackReminderEnabledChange = vi.fn();
const emitTrackReminderSettingsChanged = vi.fn();

vi.mock('@/main/services/track-reminder/settings', () => ({
    isTrackReminderEnabled: () => isTrackReminderEnabled(),
    setTrackReminderEnabled: (...args: unknown[]) => setTrackReminderEnabled(...args),
    onTrackReminderEnabledChange: (...args: unknown[]) => onTrackReminderEnabledChange(...args)
}));

vi.mock('@/main/ipc/track-reminder-events', () => ({
    emitTrackReminderSettingsChanged: (...args: unknown[]) =>
        emitTrackReminderSettingsChanged(...args)
}));

type Handler = (event: unknown, payload?: unknown) => unknown;

const mainSender = { id: 'main' };

function createWindow(destroyed = false) {
    return { isDestroyed: () => destroyed, webContents: mainSender };
}

async function register(win: ReturnType<typeof createWindow> | null = createWindow()) {
    const { registerTrackReminderHandlers } = await import('@/main/ipc/track-reminder');
    const handlers: Record<string, Handler> = {};

    registerTrackReminderHandlers(
        { handle: (channel: string, handler: Handler) => (handlers[channel] = handler) } as never,
        () => win as never
    );

    return { handlers, win };
}

const fromMain = { sender: mainSender };
const forbidden = { ok: false, error: { code: 'forbidden' } };

describe('track reminder IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const mock of [
            isTrackReminderEnabled,
            setTrackReminderEnabled,
            onTrackReminderEnabledChange,
            emitTrackReminderSettingsChanged
        ]) {
            mock.mockReset();
        }
        isTrackReminderEnabled.mockReturnValue(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('registers both channels', async () => {
        const { handlers } = await register();

        expect(Object.keys(handlers).sort()).toEqual([
            'track-reminder:get-settings',
            'track-reminder:set-enabled'
        ]);
    });

    it('answers the current settings to the main window', async () => {
        isTrackReminderEnabled.mockReturnValue(false);
        const { handlers } = await register();

        expect(handlers['track-reminder:get-settings'](fromMain)).toEqual({
            ok: true,
            settings: { enabled: false }
        });
    });

    it.each([
        ['another sender', () => createWindow(), { sender: { id: 'tray' } }],
        ['a destroyed window', () => createWindow(true), fromMain],
        ['no window', () => null, fromMain]
    ])('rejects both channels from %s without touching the service', async (_n, win, event) => {
        const { handlers } = await register(win());

        expect(handlers['track-reminder:get-settings'](event)).toEqual(forbidden);
        expect(handlers['track-reminder:set-enabled'](event, { enabled: false })).toEqual(
            forbidden
        );
        expect(setTrackReminderEnabled).not.toHaveBeenCalled();
    });

    it('checks the sender before the payload', async () => {
        const { handlers } = await register();

        expect(handlers['track-reminder:set-enabled']({ sender: {} }, 'junk')).toEqual(forbidden);
    });

    it('sets the value and answers the current settings', async () => {
        const { handlers } = await register();
        setTrackReminderEnabled.mockImplementation((enabled: boolean) =>
            isTrackReminderEnabled.mockReturnValue(enabled)
        );

        expect(handlers['track-reminder:set-enabled'](fromMain, { enabled: false })).toEqual({
            ok: true,
            settings: { enabled: false }
        });
        expect(setTrackReminderEnabled).toHaveBeenCalledWith(false);
    });

    it.each([
        ['undefined', undefined],
        ['null', null],
        ['empty object', {}],
        ['string flag', { enabled: 'false' }],
        ['number flag', { enabled: 1 }],
        ['extra key', { enabled: true, extra: 1 }],
        ['bare boolean', true]
    ])('rejects a %s payload', async (_n, payload) => {
        const { handlers } = await register();

        expect(handlers['track-reminder:set-enabled'](fromMain, payload)).toEqual({
            ok: false,
            error: { code: 'validation_failed' }
        });
        expect(setTrackReminderEnabled).not.toHaveBeenCalled();
    });

    it('answers unknown_error when the service throws', async () => {
        setTrackReminderEnabled.mockImplementation(() => {
            throw new Error('disk full');
        });
        const { handlers } = await register();

        expect(handlers['track-reminder:set-enabled'](fromMain, { enabled: false })).toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('answers unknown_error when reading the setting throws', async () => {
        isTrackReminderEnabled.mockImplementation(() => {
            throw new Error('no userData');
        });
        const { handlers } = await register();

        expect(handlers['track-reminder:get-settings'](fromMain)).toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('forwards service changes to the main window', async () => {
        const { win } = await register();
        const listener = onTrackReminderEnabledChange.mock.calls[0][0] as (e: boolean) => void;

        listener(false);

        expect(emitTrackReminderSettingsChanged).toHaveBeenCalledWith(win, { enabled: false });
    });
});
