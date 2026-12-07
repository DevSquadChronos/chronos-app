import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeTimeZone, setActiveTimeZone, systemTimeZone } from '@/helpers/timezone';
import { useTimezone } from '@/renderer/contexts/TimezoneProvider';
import { WithTimezone } from './test-utils/providers';

let pushed;
const unsubscribe = vi.fn();

function Probe() {
    return <span data-testid="zone">{useTimezone().timeZone}</span>;
}

function renderProvider() {
    return render(
        <WithTimezone>
            <Probe />
        </WithTimezone>
    );
}

describe('TimezoneProvider (DTT-292)', () => {
    beforeEach(() => {
        pushed = null;
        unsubscribe.mockReset();
        window.api = {
            timezone: {
                getEffective: vi.fn().mockResolvedValue('Asia/Tokyo'),
                onChanged: vi.fn((callback) => {
                    pushed = callback;

                    return unsubscribe;
                })
            }
        };
        setActiveTimeZone(null);
    });

    afterEach(() => {
        cleanup();
        setActiveTimeZone(null);
        delete window.api;
    });

    it('starts on the computer timezone', () => {
        window.api.timezone.getEffective.mockReturnValue(new Promise(() => {}));
        renderProvider();

        expect(screen.getByTestId('zone')).toHaveTextContent(systemTimeZone());
    });

    it('adopts the cached effective timezone from main', async () => {
        renderProvider();

        await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('Asia/Tokyo'));
        expect(activeTimeZone()).toBe('Asia/Tokyo');
    });

    it('stays on the computer timezone when none is cached', async () => {
        window.api.timezone.getEffective.mockResolvedValue(null);
        renderProvider();

        await act(async () => {});

        expect(screen.getByTestId('zone')).toHaveTextContent(systemTimeZone());
    });

    it('follows a pushed change without a restart', async () => {
        renderProvider();
        await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('Asia/Tokyo'));

        act(() => pushed('America/Sao_Paulo'));

        expect(screen.getByTestId('zone')).toHaveTextContent('America/Sao_Paulo');
        expect(activeTimeZone()).toBe('America/Sao_Paulo');
    });

    it('falls back to the computer timezone when main clears it', async () => {
        renderProvider();
        await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('Asia/Tokyo'));

        act(() => pushed(null));

        expect(screen.getByTestId('zone')).toHaveTextContent(systemTimeZone());
        expect(activeTimeZone()).toBe(systemTimeZone());
    });

    it('does not let a late cache read undo a newer push', async () => {
        let resolveCached;
        window.api.timezone.getEffective.mockReturnValue(
            new Promise((resolve) => {
                resolveCached = resolve;
            })
        );
        renderProvider();

        act(() => pushed('America/Sao_Paulo'));
        await act(async () => resolveCached('Asia/Tokyo'));

        expect(screen.getByTestId('zone')).toHaveTextContent('America/Sao_Paulo');
    });

    it('stops listening once unmounted', () => {
        const { unmount } = renderProvider();

        unmount();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('works without the bridge', () => {
        delete window.api;

        renderProvider();

        expect(screen.getByTestId('zone')).toHaveTextContent(systemTimeZone());
    });
});
