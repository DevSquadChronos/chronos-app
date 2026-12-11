import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPendingPrompt = vi.fn();
const markWorking = vi.fn();
const markNotWorking = vi.fn();
const dismiss = vi.fn();

vi.mock('@/main/services/idle', () => ({
    getPendingPrompt: (...args: unknown[]) => getPendingPrompt(...args),
    markWorking: (...args: unknown[]) => markWorking(...args),
    markNotWorking: (...args: unknown[]) => markNotWorking(...args),
    dismiss: (...args: unknown[]) => dismiss(...args)
}));

const RESOLVERS: Record<string, ReturnType<typeof vi.fn>> = {
    'idle:working': markWorking,
    'idle:not-working': markNotWorking,
    'idle:dismiss': dismiss
};

const ANSWER_CHANNELS = Object.keys(RESOLVERS);

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>;

const EPISODE_ID = '0d6d7f8e-1a2b-4c3d-9e0f-112233445566';

const PROMPT = {
    episodeId: EPISODE_ID,
    idleStartedAt: '2026-09-04T13:00:00.000Z',
    idleMs: 300_000,
    task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' }
};

async function register() {
    const { registerIdleHandlers } = await import('@/main/ipc/idle');
    const handlers: Record<string, Handler> = {};

    registerIdleHandlers({
        handle: (channel: string, handler: Handler) => (handlers[channel] = handler)
    } as never);

    return handlers;
}

describe('idle IPC', () => {
    beforeEach(() => {
        vi.resetModules();
        getPendingPrompt.mockReset();
        markWorking.mockReset();
        markNotWorking.mockReset();
        dismiss.mockReset();
        getPendingPrompt.mockReturnValue(null);
        markWorking.mockReturnValue({ ok: true, tracking: null });
        markNotWorking.mockReturnValue({ ok: true, tracking: null });
        dismiss.mockReturnValue({ ok: true, tracking: null });
    });

    it('registers every idle channel', async () => {
        const handlers = await register();

        expect(handlers['idle:get-prompt']).toBeTypeOf('function');
        expect(handlers['idle:working']).toBeTypeOf('function');
        expect(handlers['idle:not-working']).toBeTypeOf('function');
        expect(handlers['idle:dismiss']).toBeTypeOf('function');
    });

    it('reports no prompt at rest', async () => {
        const handlers = await register();

        await expect(handlers['idle:get-prompt']({})).resolves.toEqual({
            ok: true,
            prompt: null
        });
    });

    it('hands the waiting prompt to a renderer that mounts late', async () => {
        getPendingPrompt.mockReturnValue(PROMPT);

        const handlers = await register();

        await expect(handlers['idle:get-prompt']({})).resolves.toEqual({
            ok: true,
            prompt: PROMPT
        });
    });

    it.each(ANSWER_CHANNELS)('%s answers for the episode named', async (channel) => {
        const handlers = await register();
        const resolver = RESOLVERS[channel];

        resolver.mockReturnValue({ ok: true, tracking: { sessionId: EPISODE_ID } });

        await expect(handlers[channel]({}, { episodeId: EPISODE_ID })).resolves.toEqual({
            ok: true,
            tracking: { sessionId: EPISODE_ID }
        });
        expect(resolver).toHaveBeenCalledWith(EPISODE_ID);
    });

    it.each(ANSWER_CHANNELS)('%s passes a refusal straight through', async (channel) => {
        const handlers = await register();
        const resolver = RESOLVERS[channel];

        resolver.mockReturnValue({ ok: false, error: { code: 'stale_episode' } });

        await expect(handlers[channel]({}, { episodeId: EPISODE_ID })).resolves.toEqual({
            ok: false,
            error: { code: 'stale_episode' }
        });
    });

    it.each([
        ['nothing', undefined],
        ['a missing id', {}],
        ['an id that is not a uuid', { episodeId: 'not-an-episode' }],
        ['an id of the wrong type', { episodeId: 42 }],
        ['a string instead of an object', 'episode'],
        ['null', null]
    ])('refuses %s without reaching the service', async (_label, payload) => {
        const handlers = await register();

        for (const channel of ANSWER_CHANNELS) {
            await expect(handlers[channel]({}, payload)).resolves.toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        }

        expect(markWorking).not.toHaveBeenCalled();
        expect(markNotWorking).not.toHaveBeenCalled();
        expect(dismiss).not.toHaveBeenCalled();
    });
});
