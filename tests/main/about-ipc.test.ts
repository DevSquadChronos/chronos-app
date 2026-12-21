import { beforeEach, describe, expect, it, vi } from 'vitest';

const openExternal = vi.fn();

vi.mock('electron', () => ({
    app: { getVersion: () => '1.4.0' },
    shell: { openExternal: (url: string) => openExternal(url) }
}));

const aboutFrame = {};
const aboutContents = { mainFrame: aboutFrame };
const setAboutHeight = vi.fn();
let currentAbout: unknown = aboutContents;

vi.mock('@/main/native/about/window', () => ({
    getAboutWebContents: () => currentAbout,
    setAboutHeight: (height: number) => setAboutHeight(height)
}));

vi.mock('@/main/services/clock', () => ({
    TrustedDate: class extends Date {
        constructor() {
            super('2027-01-02T12:00:00Z');
        }
    }
}));

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const aboutEvent = { sender: aboutContents, senderFrame: aboutFrame };

async function register() {
    const { registerAboutHandlers } = await import('@/main/ipc/about');
    const handlers: Record<string, Handler> = {};
    const ipc = {
        handle: vi.fn((channel: string, handler: Handler) => {
            handlers[channel] = handler;
        })
    };

    registerAboutHandlers(ipc as never);

    return handlers;
}

describe('about IPC (DTT-374)', () => {
    beforeEach(() => {
        vi.resetModules();
        setAboutHeight.mockReset();
        openExternal.mockReset().mockResolvedValue(undefined);
        currentAbout = aboutContents;
        vi.stubEnv('CHRONOS_REPOSITORY_URL', 'https://github.com/DevSquadChronos/chronos-app');
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('registers the named about channels', async () => {
        const handlers = await register();

        expect(Object.keys(handlers).sort()).toEqual([
            'about:get-info',
            'about:open-license',
            'about:open-source',
            'about:set-height'
        ]);
    });

    describe('sender guard', () => {
        it.each([
            ['the main window', { sender: {}, senderFrame: {} }],
            ['a child frame of the about window', { sender: aboutContents, senderFrame: {} }],
            ['an event without a frame', { sender: aboutContents, senderFrame: null }]
        ])('rejects %s', async (_label, event) => {
            const handlers = await register();

            await expect(handlers['about:get-info'](event)).rejects.toThrow(
                'about: unauthorized sender'
            );
            await expect(handlers['about:set-height'](event, { height: 300 })).rejects.toThrow(
                'about: unauthorized sender'
            );
            expect(setAboutHeight).not.toHaveBeenCalled();
            expect(console.error).toHaveBeenCalledWith(
                '[about] rejected sender for about:get-info'
            );
        });

        it('rejects every channel when no about window is open', async () => {
            currentAbout = null;

            const handlers = await register();

            await expect(handlers['about:get-info'](aboutEvent)).rejects.toThrow(
                'about: unauthorized sender'
            );
        });
    });

    describe('about:get-info', () => {
        it('returns the app version and the trusted-time year', async () => {
            const handlers = await register();

            await expect(handlers['about:get-info'](aboutEvent)).resolves.toEqual({
                version: '1.4.0',
                year: 2027
            });
        });
    });

    describe('about:set-height', () => {
        it('resizes with a valid height', async () => {
            const handlers = await register();

            await handlers['about:set-height'](aboutEvent, { height: 321 });

            expect(setAboutHeight).toHaveBeenCalledWith(321);
        });

        it.each([
            ['missing', undefined],
            ['null', null],
            ['an extra key', { height: 300, width: 5 }],
            ['a float', { height: 300.5 }],
            ['zero', { height: 0 }],
            ['above the max', { height: 2001 }],
            ['a string', { height: '300' }]
        ])('rejects a payload that is %s', async (_label, payload) => {
            const handlers = await register();

            await expect(handlers['about:set-height'](aboutEvent, payload)).rejects.toThrow(
                'about: invalid height'
            );
            expect(setAboutHeight).not.toHaveBeenCalled();
        });
    });

    describe.each([
        ['about:open-license', 'https://github.com/DevSquadChronos/chronos-app/blob/HEAD/LICENSE'],
        ['about:open-source', 'https://github.com/DevSquadChronos/chronos-app']
    ])('%s', (channel, url) => {
        it('opens the fixed url and resolves ok', async () => {
            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).resolves.toEqual({ ok: true });
            expect(openExternal).toHaveBeenCalledTimes(1);
            expect(openExternal).toHaveBeenCalledWith(url);
        });

        it('ignores any payload the renderer sends', async () => {
            const handlers = await register();

            await handlers[channel](aboutEvent, 'https://evil.example/');

            expect(openExternal).toHaveBeenCalledWith(url);
        });

        it('answers forbidden to a foreign sender and opens nothing', async () => {
            const handlers = await register();

            await expect(handlers[channel]({ sender: {}, senderFrame: {} })).resolves.toEqual({
                ok: false,
                error: { code: 'forbidden' }
            });
            expect(openExternal).not.toHaveBeenCalled();
            expect(console.error).toHaveBeenCalledWith(`[about] rejected sender for ${channel}`);
        });

        it('answers unknown_error when the build define is missing', async () => {
            vi.stubEnv('CHRONOS_REPOSITORY_URL', '');

            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(openExternal).not.toHaveBeenCalled();
            expect(console.error).toHaveBeenCalledWith(`[about] no url configured for ${channel}`);
        });

        it('answers unknown_error and logs when the OS refuses to open the url', async () => {
            openExternal.mockRejectedValue(new Error('no browser'));

            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
            expect(console.error).toHaveBeenCalledWith(
                `[about] could not open the url for ${channel}`,
                expect.any(Error)
            );
        });
    });
});
