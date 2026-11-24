import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TimezoneDialog from '@/renderer/components/settings/TimezoneDialog';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import useTimezoneSetting from '@/renderer/hooks/use-timezone-setting';
import { LOAD_STATUS } from '@/renderer/lib/status';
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

function DialogHarness({ open, onOpenChange }) {
    const { activeOrganizationSlug, status } = useOrganizations();
    const setting = useTimezoneSetting(activeOrganizationSlug, open);
    const noOrganization = status !== LOAD_STATUS.LOADING && !activeOrganizationSlug;

    return (
        <TimezoneDialog
            open={open}
            onOpenChange={onOpenChange}
            setting={setting}
            noOrganization={noOrganization}
        />
    );
}

async function renderDialog(open = true) {
    const onOpenChange = vi.fn();

    render(
        <WithOrganizations>
            <DialogHarness open={open} onOpenChange={onOpenChange} />
        </WithOrganizations>
    );
    await act(async () => {});
    await act(async () => {});

    return { onOpenChange };
}

const options = () => screen.queryAllByRole('option');
const optionNamed = (pattern) => options().find((option) => pattern.test(option.textContent));

describe('TimezoneDialog (DTT-292)', () => {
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

    it('renders nothing while closed and loads nothing', async () => {
        const api = mockApi();

        await renderDialog(false);

        expect(options()).toHaveLength(0);
        expect(api.getState).not.toHaveBeenCalled();
    });

    it('loads the state of the active organization when opened', async () => {
        const api = mockApi();

        await renderDialog();

        expect(api.getState).toHaveBeenCalledWith('acme');
    });

    it('marks Organization default selected when the member follows it', async () => {
        mockApi();

        await renderDialog();

        const selected = options().filter(
            (option) => option.getAttribute('aria-checked') === 'true'
        );

        expect(selected).toHaveLength(1);
        expect(selected[0]).toHaveTextContent('Organization default (America/New_York)');
    });

    it('marks the personal timezone selected and keeps the default visible', async () => {
        mockApi({ state: CUSTOM });

        await renderDialog();

        const selected = options().filter(
            (option) => option.getAttribute('aria-checked') === 'true'
        );

        expect(selected).toHaveLength(1);
        expect(selected[0]).toHaveTextContent('America/Sao_Paulo');
        expect(optionNamed(/Organization default \(America\/New_York\)/)).toBeTruthy();
    });

    it('shows the Yours badge on the device timezone entry', async () => {
        mockApi();

        await renderDialog();

        expect(within(optionNamed(/Asia\/Tokyo/)).getByText('Yours')).toBeInTheDocument();
        expect(screen.getAllByText('Yours')).toHaveLength(1);
    });

    it('shows both labels on one entry when the device timezone is the organization default', async () => {
        vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
            timeZone: 'America/New_York'
        });
        mockApi();

        await renderDialog();

        const entry = optionNamed(/Organization default/);

        expect(within(entry).getByText('Yours')).toBeInTheDocument();
        expect(
            options().filter((option) => /America\/New_York/.test(option.textContent))
        ).toHaveLength(1);
    });

    it('states the choice applies to every organization', async () => {
        mockApi();

        await renderDialog();

        expect(screen.getByText(/all your organizations/i)).toBeInTheDocument();
    });

    it('narrows the list as the member types', async () => {
        mockApi();

        await renderDialog();
        fireEvent.change(screen.getByPlaceholderText(/search timezones/i), {
            target: { value: 'lisb' }
        });

        await waitFor(() => expect(options()).toHaveLength(1));
        expect(options()[0]).toHaveTextContent('Europe/Lisbon');
    });

    it('saves the chosen timezone and shows it selected', async () => {
        const set = vi.fn().mockResolvedValue({
            ok: true,
            state: {
                custom: 'Europe/Lisbon',
                organization: 'America/New_York',
                effective: 'Europe/Lisbon'
            }
        });
        mockApi({ set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Europe\/Lisbon/)));

        expect(set).toHaveBeenCalledWith('acme', 'Europe/Lisbon');
        expect(optionNamed(/Europe\/Lisbon/)).toHaveAttribute('aria-checked', 'true');
    });

    it('saves the device timezone as the personal choice', async () => {
        const set = vi.fn().mockResolvedValue({
            ok: true,
            state: { custom: SYSTEM_ZONE, organization: 'America/New_York', effective: SYSTEM_ZONE }
        });
        mockApi({ set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Asia\/Tokyo/)));

        expect(set).toHaveBeenCalledWith('acme', SYSTEM_ZONE);
    });

    it('clears the personal timezone with null when the default is chosen', async () => {
        const set = vi.fn().mockResolvedValue({ ok: true, state: FOLLOWING });
        mockApi({ state: CUSTOM, set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Organization default/)));

        expect(set).toHaveBeenCalledWith('acme', null);
        expect(optionNamed(/Organization default/)).toHaveAttribute('aria-checked', 'true');
    });

    it('disables the selector while the request is in flight and ignores a second pick', async () => {
        let finish;
        const set = vi.fn(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        mockApi({ set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Europe\/Lisbon/)));

        expect(screen.getByPlaceholderText(/search timezones/i)).toBeDisabled();
        expect(optionNamed(/Europe\/Lisbon/)).toHaveAttribute('aria-checked', 'true');

        await act(async () => fireEvent.click(optionNamed(/Asia\/Kolkata/)));

        expect(set).toHaveBeenCalledTimes(1);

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

        expect(screen.getByPlaceholderText(/search timezones/i)).not.toBeDisabled();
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

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Asia\/Calcutta/)));

        expect(set).toHaveBeenCalledWith('acme', 'Asia/Calcutta');
        expect(screen.getByRole('alert')).toHaveTextContent(/not accepted/i);
        expect(optionNamed(/Organization default/)).toHaveAttribute('aria-checked', 'true');
        expect(optionNamed(/Asia\/Calcutta/)).toHaveAttribute('aria-checked', 'false');
        expect(screen.getByPlaceholderText(/search timezones/i)).not.toBeDisabled();

        await act(async () => fireEvent.click(optionNamed(/Asia\/Kolkata/)));

        expect(set).toHaveBeenCalledWith('acme', 'Asia/Kolkata');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(optionNamed(/Asia\/Kolkata/)).toHaveAttribute('aria-checked', 'true');
    });

    it('restores the previous personal timezone on any other failure', async () => {
        const set = vi.fn().mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        mockApi({ state: CUSTOM, set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Europe\/Lisbon/)));

        expect(screen.getByRole('alert')).toHaveTextContent(/connection|offline/i);
        expect(optionNamed(/America\/Sao_Paulo/)).toHaveAttribute('aria-checked', 'true');
    });

    it('restores the selection when the bridge call rejects', async () => {
        const set = vi.fn().mockRejectedValue(new Error('boom'));
        mockApi({ set });

        await renderDialog();
        await act(async () => fireEvent.click(optionNamed(/Europe\/Lisbon/)));

        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(optionNamed(/Organization default/)).toHaveAttribute('aria-checked', 'true');
    });

    it('shows a message and no list when the state cannot be loaded', async () => {
        const api = mockApi();
        api.getState.mockResolvedValue({ ok: false, error: { code: 'rate_limited' } });

        await renderDialog();

        expect(screen.getByRole('alert')).toHaveTextContent(/too many/i);
        expect(options()).toHaveLength(0);
    });

    it('shows the failure when there is no active organization', async () => {
        const api = mockApi();
        window.api.organizations.list.mockResolvedValue({ ok: true, organizations: [] });

        await renderDialog();

        expect(api.getState).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toBeInTheDocument();
    });
});
