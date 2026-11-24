import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TimezoneCard from '@/renderer/components/settings/TimezoneCard';
import { WithOrganizations } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

const FOLLOWING = {
    custom: null,
    organization: 'America/New_York',
    effective: 'America/New_York'
};
const CUSTOM = {
    custom: 'America/Sao_Paulo',
    organization: 'America/New_York',
    effective: 'America/Sao_Paulo'
};

const SYSTEM_ZONE = 'Asia/Tokyo';

function mockApi({ state = FOLLOWING, set = vi.fn() } = {}) {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS }),
            setActive: vi.fn().mockResolvedValue({ ok: true })
        },
        timezone: {
            getState: vi.fn().mockResolvedValue({ ok: true, state }),
            set
        }
    };

    return window.api.timezone;
}

async function renderCard() {
    render(
        <WithOrganizations>
            <TimezoneCard />
        </WithOrganizations>
    );
    await act(async () => {});
    await act(async () => {});
}

const trigger = () => screen.getByRole('combobox', { name: 'Timezone', hidden: true });

async function openList() {
    await act(async () => fireEvent.click(trigger()));
}

async function renderOpen() {
    await renderCard();
    await openList();
}

const options = () => screen.queryAllByRole('option');
const optionNamed = (pattern) => options().find((option) => pattern.test(option.textContent));

describe('TimezoneCombobox (DTT-292)', () => {
    beforeEach(() => {
        vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue([
            'America/New_York',
            'America/Sao_Paulo',
            'Asia/Calcutta',
            'Asia/Kolkata',
            'Asia/Tokyo',
            'Europe/Lisbon'
        ]);
        vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
            timeZone: SYSTEM_ZONE
        });
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        delete window.api;
    });

    it('renders only the trigger while closed, and loads the active organization', async () => {
        const api = mockApi();

        await renderCard();

        expect(options()).toHaveLength(0);
        expect(api.getState).toHaveBeenCalledWith('acme');
    });

    it('shows the followed organization zone on the trigger without a suffix', async () => {
        mockApi();

        await renderCard();

        expect(trigger()).toHaveTextContent('New York, America');
        expect(trigger()).not.toHaveTextContent('(org)');
    });

    it('shows the personal timezone on the trigger without a suffix', async () => {
        mockApi({ state: CUSTOM });

        await renderCard();

        expect(trigger()).toHaveTextContent('Sao Paulo, America');
        expect(trigger()).not.toHaveTextContent('(org)');
    });

    it('marks the Org entry selected when the member follows it', async () => {
        mockApi();

        await renderOpen();

        const selected = options().filter(
            (option) => option.getAttribute('aria-checked') === 'true'
        );

        expect(selected).toHaveLength(1);
        expect(selected[0]).toHaveTextContent('New York, America');
        expect(selected[0]).toHaveTextContent('(org)');
    });

    it('marks the personal timezone selected and keeps the default visible', async () => {
        mockApi({ state: CUSTOM });

        await renderOpen();

        const selected = options().filter(
            (option) => option.getAttribute('aria-checked') === 'true'
        );

        expect(selected).toHaveLength(1);
        expect(selected[0]).toHaveTextContent('Sao Paulo, America');
        expect(optionNamed(/New York, America/)).toBeTruthy();
    });

    it('marks the device timezone entry as yours on the device timezone entry', async () => {
        mockApi();

        await renderOpen();

        expect(optionNamed(/Tokyo, Asia/)).toHaveTextContent('(yours)');
        expect(trigger()).not.toHaveTextContent('(yours)');
    });

    it('shows both labels on one entry when the device timezone is the organization default', async () => {
        vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
            timeZone: 'America/New_York'
        });
        mockApi();

        await renderOpen();

        const entry = optionNamed(/New York, America/);

        expect(entry).toHaveTextContent('(org, yours)');
        expect(
            options().filter((option) => /New York, America/.test(option.textContent))
        ).toHaveLength(1);
    });

    it('keeps the org entry pinned below the scrolling list', async () => {
        mockApi({ state: CUSTOM });

        await renderOpen();

        const pinned = screen.getByRole('listbox', { name: /organization timezone/i });
        const list = document.querySelector('[cmdk-list]');

        expect(within(pinned).getByRole('option')).toHaveTextContent('New York, America (org)');
        expect(list).not.toContainElement(pinned);
        expect(
            list.compareDocumentPosition(pinned) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
    });

    it('states the choice applies to every organization', async () => {
        mockApi();

        await renderCard();

        expect(screen.getByText(/all your organizations/i)).toBeInTheDocument();
    });

    it('narrows the list as the member types', async () => {
        mockApi();

        await renderOpen();
        fireEvent.change(screen.getByPlaceholderText(/search by city or time zone/i), {
            target: { value: 'lisb' }
        });

        await waitFor(() => expect(options()).toHaveLength(2));
        expect(options()[0]).toHaveTextContent('Lisbon, Europe');
        expect(options()[1]).toHaveTextContent('New York, America');
    });

    it('shows the UTC offset in each option and finds a zone by its IANA name', async () => {
        mockApi();

        await renderOpen();

        expect(optionNamed(/Lisbon, Europe/)).toHaveTextContent(
            /^\(UTC [+-]\d{2}:\d{2}\) Lisbon, Europe/
        );

        fireEvent.change(screen.getByPlaceholderText(/search by city or time zone/i), {
            target: { value: 'Sao_Paulo' }
        });

        await waitFor(() => expect(optionNamed(/Sao Paulo, America/)).toBeTruthy());
        expect(optionNamed(/Lisbon, Europe/)).toBeUndefined();
    });

    it('saves the chosen timezone, closes the list and shows it on the trigger', async () => {
        const set = vi.fn().mockResolvedValue({
            ok: true,
            state: {
                custom: 'Europe/Lisbon',
                organization: 'America/New_York',
                effective: 'Europe/Lisbon'
            }
        });
        mockApi({ set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Lisbon, Europe/)));

        expect(set).toHaveBeenCalledWith('acme', 'Europe/Lisbon');
        expect(options()).toHaveLength(0);
        expect(trigger()).toHaveTextContent('Lisbon, Europe');
    });

    it('saves the device timezone as the personal choice', async () => {
        const set = vi.fn().mockResolvedValue({
            ok: true,
            state: { custom: SYSTEM_ZONE, organization: 'America/New_York', effective: SYSTEM_ZONE }
        });
        mockApi({ set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Tokyo, Asia/)));

        expect(set).toHaveBeenCalledWith('acme', SYSTEM_ZONE);
    });

    it('clears the personal timezone with null when the Org entry is chosen', async () => {
        const set = vi.fn().mockResolvedValue({ ok: true, state: FOLLOWING });
        mockApi({ state: CUSTOM, set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/New York, America/)));

        expect(set).toHaveBeenCalledWith('acme', null);
        expect(trigger()).toHaveTextContent('New York, America');
        expect(trigger()).not.toHaveTextContent('(org)');
    });

    it('disables the trigger while the request is in flight', async () => {
        let finish;
        const set = vi.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        mockApi({ set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Lisbon, Europe/)));

        expect(trigger()).toBeDisabled();
        expect(trigger()).toHaveTextContent('Lisbon, Europe');

        await act(async () =>
            finish({
                ok: true,
                state: {
                    custom: 'Europe/Lisbon',
                    organization: 'America/New_York',
                    effective: 'Europe/Lisbon'
                }
            })
        );

        expect(trigger()).not.toBeDisabled();
        expect(set).toHaveBeenCalledTimes(1);
    });

    it('explains a rejected alias, restores the selection and stays usable', async () => {
        const set = vi
            .fn()
            .mockResolvedValueOnce({ ok: false, error: { code: 'invalid_timezone' } })
            .mockResolvedValueOnce({
                ok: true,
                state: {
                    custom: 'Asia/Kolkata',
                    organization: 'America/New_York',
                    effective: 'Asia/Kolkata'
                }
            });
        mockApi({ set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Calcutta, Asia/)));

        expect(set).toHaveBeenCalledWith('acme', 'Asia/Calcutta');
        expect(screen.getByRole('alert')).toHaveTextContent(/not accepted/i);
        expect(trigger()).toHaveTextContent('New York, America');
        expect(trigger()).not.toBeDisabled();

        await openList();
        await act(async () => fireEvent.click(optionNamed(/Kolkata, Asia/)));

        expect(set).toHaveBeenCalledWith('acme', 'Asia/Kolkata');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(trigger()).toHaveTextContent('Kolkata, Asia');
    });

    it('restores the previous personal timezone on any other failure', async () => {
        const set = vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        mockApi({ state: CUSTOM, set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Lisbon, Europe/)));

        expect(screen.getByRole('alert')).toHaveTextContent(/connection|offline/i);
        expect(trigger()).toHaveTextContent('Sao Paulo, America');
    });

    it('restores the selection when the bridge call rejects', async () => {
        const set = vi.fn().mockRejectedValue(new Error('boom'));
        mockApi({ set });

        await renderOpen();
        await act(async () => fireEvent.click(optionNamed(/Lisbon, Europe/)));

        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(trigger()).toHaveTextContent('New York, America');
    });

    it('shows a message and a disabled trigger when the state cannot be loaded', async () => {
        const api = mockApi();
        api.getState.mockResolvedValue({ ok: false, error: { code: 'rate_limited' } });

        await renderCard();

        expect(screen.getByRole('alert')).toHaveTextContent(/too many/i);
        expect(trigger()).toBeDisabled();
    });

    it('shows the failure when there is no active organization', async () => {
        const api = mockApi();
        window.api.organizations.list.mockResolvedValue({ ok: true, organizations: [] });

        await renderCard();

        expect(api.getState).not.toHaveBeenCalled();
        expect(trigger()).toBeDisabled();
        expect(screen.getByRole('alert')).toBeInTheDocument();
    });
});
