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
const foreignEvent = { sender: {}, senderFrame: {} };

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

const OPEN_CHANNELS = [
    ['about:open-license', 'https://github.com/DevSquadChronos/chronos-app/blob/HEAD/LICENSE'],
    ['about:open-source', 'https://github.com/DevSquadChronos/chronos-app']
] as const;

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
        const CHANNELS = [
            'about:get-info',
            'about:set-height',
            'about:open-license',
            'about:open-source'
        ];

        it.each(CHANNELS)('rejects a foreign sender on %s and logs it', async (channel) => {
            const handlers = await register();

            await expect(handlers[channel](foreignEvent, { height: 300 })).rejects.toThrow(
                'about: unauthorized sender'
            );
            expect(openExternal).not.toHaveBeenCalled();
            expect(setAboutHeight).not.toHaveBeenCalled();
            expect(console.error).toHaveBeenCalledWith(`[about] rejected sender for ${channel}`);
        });

        it('rejects a child frame of the about window', async () => {
            const handlers = await register();

            await expect(
                handlers['about:get-info']({ sender: aboutContents, senderFrame: {} })
            ).rejects.toThrow('about: unauthorized sender');
        });

        it('rejects an event without a frame', async () => {
            const handlers = await register();

            await expect(
                handlers['about:get-info']({ sender: aboutContents, senderFrame: null })
            ).rejects.toThrow('about: unauthorized sender');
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

    describe.each(OPEN_CHANNELS)('%s', (channel, url) => {
        it('opens the fixed url and resolves', async () => {
            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).resolves.toBeUndefined();
            expect(openExternal).toHaveBeenCalledTimes(1);
            expect(openExternal).toHaveBeenCalledWith(url);
        });

        it('ignores any payload the renderer sends', async () => {
            const handlers = await register();

            await handlers[channel](aboutEvent, 'https://evil.example/');

            expect(openExternal).toHaveBeenCalledWith(url);
        });

        it('rejects when the build define is missing and opens nothing', async () => {
            vi.stubEnv('CHRONOS_REPOSITORY_URL', '');

            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).rejects.toThrow('about: no url configured');
            expect(openExternal).not.toHaveBeenCalled();
            expect(console.error).toHaveBeenCalledWith(`[about] no url configured for ${channel}`);
        });

        it('rejects and logs when the OS refuses to open the url', async () => {
            openExternal.mockRejectedValue(new Error('no browser'));

            const handlers = await register();

            await expect(handlers[channel](aboutEvent)).rejects.toThrow(
                'about: could not open the link'
            );
            expect(console.error).toHaveBeenCalledWith(
                `[about] could not open the url for ${channel}`,
                expect.any(Error)
            );
        });
    });
});
