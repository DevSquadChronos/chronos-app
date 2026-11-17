import { beforeEach, describe, expect, it, vi } from 'vitest';

const getTrackReminderSettings = vi.fn();
const setTrackReminderEnabled = vi.fn();
const setTrackReminderFirstMinutes = vi.fn();
const onTrackReminderSettingsChange = vi.fn();
const emitTrackReminderSettingsChanged = vi.fn();

vi.mock('@/main/services/track-reminder/settings', () => ({
    getTrackReminderSettings: () => getTrackReminderSettings(),
    setTrackReminderEnabled: (...args: unknown[]) => setTrackReminderEnabled(...args),
    setTrackReminderFirstMinutes: (...args: unknown[]) => setTrackReminderFirstMinutes(...args),
    onTrackReminderSettingsChange: (...args: unknown[]) => onTrackReminderSettingsChange(...args)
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
const SETTINGS = { enabled: true, firstReminderMinutes: 2 };
const forbidden = { ok: false, error: { code: 'forbidden' } };

describe('track reminder IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        for (const mock of [
            getTrackReminderSettings,
            setTrackReminderEnabled,
            setTrackReminderFirstMinutes,
            onTrackReminderSettingsChange,
            emitTrackReminderSettingsChanged
        ]) {
            mock.mockReset();
        }
        getTrackReminderSettings.mockReturnValue(SETTINGS);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('registers three channels', async () => {
        const { handlers } = await register();

        expect(Object.keys(handlers).sort()).toEqual([
            'track-reminder:get-settings',
            'track-reminder:set-enabled',
            'track-reminder:set-first-reminder-minutes'
        ]);
    });

    it('answers the current settings to the main window', async () => {
        getTrackReminderSettings.mockReturnValue({ enabled: false, firstReminderMinutes: 15 });
        const { handlers } = await register();

        expect(handlers['track-reminder:get-settings'](fromMain)).toEqual({
            ok: true,
            settings: { enabled: false, firstReminderMinutes: 15 }
        });
    });

    it.each([
        ['another sender', () => createWindow(), { sender: { id: 'tray' } }],
        ['a destroyed window', () => createWindow(true), fromMain],
        ['no window', () => null, fromMain]
    ])('rejects all channels from %s without touching the service', async (_n, win, event) => {
        const { handlers } = await register(win());

        expect(handlers['track-reminder:get-settings'](event)).toEqual(forbidden);
        expect(handlers['track-reminder:set-enabled'](event, { enabled: false })).toEqual(
            forbidden
        );
        expect(
            handlers['track-reminder:set-first-reminder-minutes'](event, { minutes: 5 })
        ).toEqual(forbidden);
        expect(setTrackReminderEnabled).not.toHaveBeenCalled();
        expect(setTrackReminderFirstMinutes).not.toHaveBeenCalled();
    });

    it('checks the sender before the payload', async () => {
        const { handlers } = await register();

        expect(handlers['track-reminder:set-enabled']({ sender: {} }, 'junk')).toEqual(forbidden);
        expect(
            handlers['track-reminder:set-first-reminder-minutes']({ sender: {} }, 'junk')
        ).toEqual(forbidden);
    });

    it('sets the value and answers the current settings', async () => {
        const { handlers } = await register();
        setTrackReminderEnabled.mockImplementation((enabled: boolean) =>
            getTrackReminderSettings.mockReturnValue({ ...SETTINGS, enabled })
        );

        expect(handlers['track-reminder:set-enabled'](fromMain, { enabled: false })).toEqual({
            ok: true,
            settings: { enabled: false, firstReminderMinutes: 2 }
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
        getTrackReminderSettings.mockImplementation(() => {
            throw new Error('no userData');
        });
        const { handlers } = await register();

        expect(handlers['track-reminder:get-settings'](fromMain)).toEqual({
            ok: false,
            error: { code: 'unknown_error' }
        });
    });

    it('sets the first reminder minutes and answers both fields', async () => {
        const { handlers } = await register();
        setTrackReminderFirstMinutes.mockImplementation((minutes: number) =>
            getTrackReminderSettings.mockReturnValue({ ...SETTINGS, firstReminderMinutes: minutes })
        );

        expect(
            handlers['track-reminder:set-first-reminder-minutes'](fromMain, { minutes: 15 })
        ).toEqual({ ok: true, settings: { enabled: true, firstReminderMinutes: 15 } });
        expect(setTrackReminderFirstMinutes).toHaveBeenCalledWith(15);
    });

    it.each([
        ['undefined', undefined],
        ['empty object', {}],
        ['zero', { minutes: 0 }],
        ['above the max', { minutes: 121 }],
        ['fraction', { minutes: 2.5 }],
        ['string', { minutes: '5' }],
        ['extra key', { minutes: 5, extra: 1 }],
        ['bare number', 5]
    ])('rejects a %s minutes payload', async (_n, payload) => {
        const { handlers } = await register();

        expect(handlers['track-reminder:set-first-reminder-minutes'](fromMain, payload)).toEqual({
            ok: false,
            error: { code: 'validation_failed' }
        });
        expect(setTrackReminderFirstMinutes).not.toHaveBeenCalled();
    });

    it.each([1, 120])('accepts the bound %i', async (minutes) => {
        const { handlers } = await register();

        expect(
            handlers['track-reminder:set-first-reminder-minutes'](fromMain, { minutes })
        ).toMatchObject({ ok: true });
        expect(setTrackReminderFirstMinutes).toHaveBeenCalledWith(minutes);
    });

    it('answers unknown_error when setting the minutes throws', async () => {
        setTrackReminderFirstMinutes.mockImplementation(() => {
            throw new Error('disk full');
        });
        const { handlers } = await register();

        expect(
            handlers['track-reminder:set-first-reminder-minutes'](fromMain, { minutes: 5 })
        ).toEqual({ ok: false, error: { code: 'unknown_error' } });
    });

    it('forwards service changes with both fields to the main window', async () => {
        const { win } = await register();
        const listener = onTrackReminderSettingsChange.mock.calls[0][0] as (s: unknown) => void;
        const settings = { enabled: false, firstReminderMinutes: 9 };

        listener(settings);

        expect(emitTrackReminderSettingsChanged).toHaveBeenCalledWith(win, settings);
    });
});
