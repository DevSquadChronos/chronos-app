import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RemindersCard from '@/renderer/components/settings/RemindersCard';
import ProfileDropdown from '@/renderer/components/sidebar/ProfileDropdown';
import ToastStack from '@/renderer/components/toast/ToastStack';
import { WithAuth, WithLocale, WithOrganizations, WithToasts } from './test-utils/providers';

const ok = (enabled, firstReminderMinutes = 2) => ({
    ok: true,
    settings: { enabled, firstReminderMinutes }
});
const fail = { ok: false, error: { code: 'unknown' } };

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });

    return { promise, resolve };
}

function mockApi({ settings = Promise.resolve(ok(true, 2)), setEnabled, setMinutes } = {}) {
    let pushed;

    window.api = {
        getAppInfo: vi.fn().mockResolvedValue({ name: 'Chronos', version: '1.0.0' }),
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
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: [] }),
            setActive: vi.fn().mockResolvedValue({ ok: true })
        },
        updates: {
            getStatus: vi.fn().mockResolvedValue({ state: 'idle' }),
            check: vi.fn(),
            quitAndInstall: vi.fn(),
            onStatusChanged: vi.fn(() => () => {})
        },
        trackReminder: {
            getSettings: vi.fn(() => settings),
            setEnabled: setEnabled ?? vi.fn(async (value) => ok(value, 2)),
            setFirstReminderMinutes: setMinutes ?? vi.fn(async (value) => ok(true, value)),
            onSettingsChanged: vi.fn((cb) => {
                pushed = cb;

                return () => {};
            })
        }
    };

    return { push: (value) => act(() => pushed(value)) };
}

async function renderCard() {
    render(
        <WithToasts>
            <RemindersCard />
            <ToastStack />
        </WithToasts>
    );
    await act(async () => {});
}

const toggle = () => screen.getByRole('switch', { name: /remind me to track time/i });
const input = () => screen.getByLabelText('Remind me after');

afterEach(() => {
    cleanup();
    delete window.api;
});

describe('RemindersCard switch', () => {
    it('shows the stored value', async () => {
        mockApi({ settings: Promise.resolve(ok(false)) });
        await renderCard();

        expect(toggle()).toHaveAttribute('aria-checked', 'false');
    });

    it('is disabled while the stored value is unknown', async () => {
        mockApi({ settings: deferred().promise });
        await renderCard();

        expect(toggle()).toBeDisabled();
    });

    it('click saves false', async () => {
        mockApi();
        await renderCard();

        fireEvent.click(toggle());

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(false);
    });

    it('turns on from off and saves true', async () => {
        mockApi({ settings: Promise.resolve(ok(false)) });
        await renderCard();

        fireEvent.click(toggle());

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'true'));
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(true);
    });

    it('shows the hint under the label', async () => {
        mockApi();
        await renderCard();

        expect(
            screen.getByText("A gentle nudge when you're working without a timer running.")
        ).toBeInTheDocument();
    });

    it('rolls back and shows a toast when the write fails', async () => {
        mockApi({ setEnabled: vi.fn().mockResolvedValue(fail) });
        await renderCard();

        fireEvent.click(toggle());

        expect(await screen.findByText(/couldn't update the reminder/i)).toBeInTheDocument();
        expect(toggle()).toHaveAttribute('aria-checked', 'true');
    });

    it('follows settings pushed from main', async () => {
        const { push } = mockApi();
        await renderCard();

        push({ enabled: false, firstReminderMinutes: 2 });

        await waitFor(() => expect(toggle()).toHaveAttribute('aria-checked', 'false'));
    });
});

describe('RemindersCard minutes input', () => {
    const setMinutes = () => window.api.trackReminder.setFirstReminderMinutes;

    it('seeds the stored value and shows the helper text', async () => {
        mockApi({ settings: Promise.resolve(ok(true, 15)) });
        await renderCard();

        expect(input()).toHaveValue(15);
        expect(
            screen.getByText(/of working without a timer running\. You will be reminded once/)
        ).toBeInTheDocument();
    });

    it('is disabled while the switch is off or the value is unknown', async () => {
        mockApi({ settings: Promise.resolve(ok(false)) });
        await renderCard();
        expect(input()).toBeDisabled();
        cleanup();

        mockApi({ settings: deferred().promise });
        await renderCard();
        expect(input()).toBeDisabled();
    });

    it('Enter commits', async () => {
        mockApi();
        await renderCard();

        fireEvent.change(input(), { target: { value: '20' } });
        fireEvent.keyDown(input(), { key: 'Enter' });

        await waitFor(() => expect(setMinutes()).toHaveBeenCalledWith(20));
        expect(input()).toHaveValue(20);
    });

    it('blur commits', async () => {
        mockApi();
        await renderCard();

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: '45' } });
        fireEvent.blur(input());

        await waitFor(() => expect(setMinutes()).toHaveBeenCalledWith(45));
    });

    it('does not write when unchanged', async () => {
        mockApi();
        await renderCard();

        fireEvent.change(input(), { target: { value: '2' } });
        fireEvent.keyDown(input(), { key: 'Enter' });
        fireEvent.blur(input());

        expect(setMinutes()).not.toHaveBeenCalled();
    });

    it.each(['0', '121', '1.5', 'abc', ''])('rejects %j with an inline error', async (raw) => {
        mockApi();
        await renderCard();

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: raw } });
        fireEvent.keyDown(input(), { key: 'Enter' });

        expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole number from 1 to 120.');
        expect(input()).toHaveAttribute('aria-invalid', 'true');
        expect(setMinutes()).not.toHaveBeenCalled();
    });

    it('reverts an invalid draft on blur', async () => {
        mockApi({ settings: Promise.resolve(ok(true, 7)) });
        await renderCard();

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: '500' } });
        fireEvent.blur(input());

        expect(input()).toHaveValue(7);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(setMinutes()).not.toHaveBeenCalled();
    });

    it('rolls back and shows a toast when the write fails', async () => {
        mockApi({ setMinutes: vi.fn().mockResolvedValue(fail) });
        await renderCard();

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: '30' } });
        fireEvent.keyDown(input(), { key: 'Enter' });

        expect(await screen.findByText(/couldn't update the reminder/i)).toBeInTheDocument();
        await waitFor(() => expect(input()).toHaveValue(2));
    });

    it('still shows the toast when the write fails after the dialog closed', async () => {
        const write = deferred();
        mockApi({ setMinutes: vi.fn(() => write.promise) });
        const { rerender } = render(
            <WithToasts>
                <RemindersCard />
                <ToastStack />
            </WithToasts>
        );
        await act(async () => {});

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: '30' } });
        fireEvent.blur(input());
        rerender(
            <WithToasts>
                <ToastStack />
            </WithToasts>
        );
        await act(async () => write.resolve(fail));

        expect(await screen.findByText(/couldn't update the reminder/i)).toBeInTheDocument();
    });

    it('follows pushed settings when not editing', async () => {
        const { push } = mockApi();
        await renderCard();

        push({ enabled: true, firstReminderMinutes: 60 });

        await waitFor(() => expect(input()).toHaveValue(60));
    });

    it('keeps an in-progress draft when settings are pushed', async () => {
        const { push } = mockApi();
        await renderCard();

        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: '9' } });
        push({ enabled: true, firstReminderMinutes: 60 });

        expect(input()).toHaveValue(9);
    });
});

describe('SettingsDialog', () => {
    it('moves the switch out of the profile menu and into Settings after Updates', async () => {
        mockApi();
        render(
            <WithAuth>
                <WithLocale>
                    <WithToasts>
                        <WithOrganizations>
                            <ProfileDropdown />
                        </WithOrganizations>
                    </WithToasts>
                </WithLocale>
            </WithAuth>
        );
        await act(async () => {});
        fireEvent.keyDown(screen.getByRole('button', { name: /jane.doe@example.com/i }), {
            key: 'ArrowDown'
        });
        await screen.findByRole('menu');

        expect(screen.queryByText('Remind me to track time')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Settings'));

        const updates = await screen.findByRole('heading', { name: 'Updates' });
        const reminders = await screen.findByRole('heading', { name: 'Reminders' });
        const timezone = await screen.findByRole('heading', { name: 'Timezone', level: 3 });

        expect(
            updates.compareDocumentPosition(reminders) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(
            reminders.compareDocumentPosition(timezone) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(screen.getByText('Remind me to track time')).toBeInTheDocument();
    });
});
