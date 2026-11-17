import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProfileDropdown from '@/renderer/components/sidebar/ProfileDropdown';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { WithAuth, WithToasts } from './test-utils/providers';

const ok = (enabled) => ({ ok: true, settings: { enabled } });

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

function mockApi({ settings = Promise.resolve(ok(true)), setEnabled } = {}) {
    let pushed;

    window.api = {
        auth: {
            getSession: vi.fn().mockResolvedValue({
                signedIn: true,
                name: 'Jane Doe',
                email: 'jane.doe@example.com'
            }),
            onSessionInvalidated: vi.fn(() => () => {}),
            onSignedOut: vi.fn(() => () => {}),
            signOut: vi.fn().mockResolvedValue({ ok: true })
        },
        tracking: { getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }) },
        trackReminder: {
            getSettings: vi.fn(() => settings),
            setEnabled: setEnabled ?? vi.fn(async (value) => ok(value)),
            onSettingsChanged: vi.fn((cb) => {
                pushed = cb;
                return () => {};
            })
        }
    };

    return { push: (value) => act(() => pushed(value)) };
}

async function openMenu() {
    render(
        <WithAuth>
            <WithToasts>
                <ProfileDropdown />
                <ToastStack />
            </WithToasts>
        </WithAuth>
    );
    await act(async () => {});
    fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
        key: 'ArrowDown'
    });
    await screen.findByRole('menu');
}

const toggle = () => screen.findByRole('menuitemcheckbox', { name: /remind me to track time/i });

describe('TrackReminderToggle', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('shows the stored value', async () => {
        mockApi({ settings: Promise.resolve(ok(false)) });
        await openMenu();

        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'false'));
    });

    it('is disabled while the stored value is unknown', async () => {
        mockApi({ settings: deferred().promise });
        await openMenu();

        expect(await toggle()).toHaveAttribute('aria-disabled', 'true');
    });

    it('click calls setEnabled and keeps the menu open', async () => {
        mockApi();
        await openMenu();
        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));

        fireEvent.click(await toggle());

        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'false'));
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(false);
        expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('turns on from off and saves true', async () => {
        mockApi({ settings: Promise.resolve(ok(false)) });
        await openMenu();
        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'false'));

        fireEvent.click(await toggle());

        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(true);
    });

    it('shows the hint under the label', async () => {
        mockApi();
        await openMenu();

        expect(
            await screen.findByText("A gentle nudge when you're working without a timer running.")
        ).toBeInTheDocument();
    });

    it('Enter toggles from the keyboard', async () => {
        mockApi();
        await openMenu();
        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));

        fireEvent.keyDown(await toggle(), { key: 'Enter' });

        await waitFor(() =>
            expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(false)
        );
    });

    it('rolls back and shows a toast when the write fails', async () => {
        mockApi({
            setEnabled: vi.fn().mockResolvedValue({ ok: false, error: { code: 'unknown' } })
        });
        await openMenu();
        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));

        fireEvent.click(await toggle());

        expect(await screen.findByText(/couldn't update the reminder/i)).toBeInTheDocument();
        expect(await toggle()).toHaveAttribute('aria-checked', 'true');
    });

    it('follows settings pushed from main', async () => {
        const { push } = mockApi();
        await openMenu();
        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'true'));

        push({ enabled: false });

        await waitFor(async () => expect(await toggle()).toHaveAttribute('aria-checked', 'false'));
    });
});
