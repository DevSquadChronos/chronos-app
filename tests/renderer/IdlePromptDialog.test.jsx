import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import IdlePromptDialog from '@/renderer/components/idle/IdlePromptDialog';

const EPISODE_ID = '0d6d7f8e-1a2b-4c3d-9e0f-112233445566';

const PROMPT = {
    episodeId: EPISODE_ID,
    idleStartedAt: '2026-09-04T13:00:00.000Z',
    idleMs: 300_000,
    expiresAt: Date.parse('2026-09-04T13:05:45.000Z'),
    responseWindowMs: 60_000,
    task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' }
};

function mockApi(prompt) {
    const listeners = [];

    window.api = {
        idle: {
            getPrompt: vi.fn().mockResolvedValue({ ok: true, prompt }),
            working: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            notWorking: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onPromptChanged: vi.fn((callback) => {
                listeners.push(callback);
                return () => listeners.splice(listeners.indexOf(callback), 1);
            })
        }
    };

    return {
        push: async (value) => {
            await act(async () => {
                listeners.forEach((listener) => listener(value));
            });
        },
        listeners
    };
}

async function renderDialog() {
    render(<IdlePromptDialog />);

    await act(async () => {
        await Promise.resolve();
    });
}

describe('IdlePromptDialog', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:05:00.000Z'));
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('stays out of the way while the member is working', async () => {
        mockApi(null);

        await renderDialog();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shows a prompt that was already waiting when the window opened', async () => {
        mockApi(PROMPT);

        await renderDialog();

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(window.api.idle.getPrompt).toHaveBeenCalledTimes(1);
    });

    it('names the task and reports how long the member was away', async () => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        expect(screen.getByRole('dialog')).toHaveTextContent('Offline sync');
        expect(screen.getByRole('dialog')).toHaveTextContent('Mobile App');
        expect(screen.getByRole('dialog')).toHaveTextContent('away for 00:05:00');
    });

    it('counts the idle stretch up and the response window down while it waits', async () => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        expect(screen.getByRole('dialog')).toHaveTextContent('away for 00:05:00');
        expect(screen.getByText('45')).toBeInTheDocument();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(30_000);
        });

        expect(screen.getByRole('dialog')).toHaveTextContent('away for 00:05:30');
        expect(screen.getByText('15')).toBeInTheDocument();
    });

    it('cannot be dismissed without answering', async () => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it.each([
        ['working', /^working$/i],
        ['notWorking', /not working/i]
    ])('answers with %s for the episode it was raised for', async (method, label) => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: label }));
        });

        expect(window.api.idle[method]).toHaveBeenCalledWith(EPISODE_ID);
    });

    it('refuses to answer the same episode twice', async () => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        let resolveWorking;
        window.api.idle.working.mockReturnValue(
            new Promise((resolve) => {
                resolveWorking = resolve;
            })
        );

        const workingButton = screen.getByRole('button', { name: /^working$/i });

        await act(async () => {
            fireEvent.click(workingButton);
        });

        expect(workingButton).toBeDisabled();
        expect(screen.getByRole('button', { name: /not working/i })).toBeDisabled();

        await act(async () => {
            resolveWorking({ ok: true, tracking: null });
        });
    });

    it('disappears when the response window closes without an answer', async () => {
        const bridge = mockApi(null);

        await renderDialog();
        await bridge.push(PROMPT);

        expect(screen.getByRole('dialog')).toBeInTheDocument();

        await bridge.push(null);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('unsubscribes from the bridge when it unmounts', async () => {
        const bridge = mockApi(null);

        render(<IdlePromptDialog />);

        await act(async () => {
            await Promise.resolve();
        });

        expect(bridge.listeners).toHaveLength(1);

        cleanup();

        expect(bridge.listeners).toHaveLength(0);
    });
});
