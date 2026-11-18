import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import { WithColorScheme, WithTimerWorkspace, WithKeyboardShortcuts } from './test-utils/providers';

const ORGANIZATIONS = [{ id: 1, slug: 'acme', name: 'Acme', isCurrent: true }];

function mockApi() {
    window.api = {
        organizations: {
            list: vi.fn().mockResolvedValue({ ok: true, organizations: ORGANIZATIONS })
        },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: [] }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            start: vi.fn(),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderPalette() {
    const result = render(
        <WithColorScheme>
            <WithTimerWorkspace>
                <WithKeyboardShortcuts>
                    <CommandPalette />
                </WithKeyboardShortcuts>
            </WithTimerWorkspace>
        </WithColorScheme>
    );

    await act(async () => {});
    await act(async () => {});

    return result;
}

function open() {
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
}

describe('CommandPalette', () => {
    beforeEach(() => mockApi());

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.removeItem('chronos-dark-mode');
        document.documentElement.classList.remove('dark');
    });

    it('does not render anything when closed', async () => {
        await renderPalette();

        expect(screen.queryByText('Focus search')).not.toBeInTheDocument();
    });

    it('lists the available actions once opened', async () => {
        await renderPalette();
        open();

        expect(await screen.findByText('Focus search')).toBeInTheDocument();
        expect(screen.getByText('Toggle sidebar')).toBeInTheDocument();
        expect(screen.getByText('Open profile menu')).toBeInTheDocument();
    });

    it('runs the action and closes when an item is picked', async () => {
        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Use dark theme'));

        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(localStorage.getItem('chronos-dark-mode')).toBe('dark');
        expect(screen.queryByText('Focus search')).not.toBeInTheDocument();
    });

    it('offers Light, Dark and System themes with the current one disabled (DTT-242)', async () => {
        await renderPalette();
        open();

        expect(await screen.findByRole('option', { name: 'Use light theme' })).toHaveAttribute(
            'aria-disabled',
            'true'
        );
        expect(screen.getByRole('option', { name: 'Use dark theme' })).toHaveAttribute(
            'aria-disabled',
            'false'
        );
        expect(screen.getByRole('option', { name: 'Use system theme (light)' })).toHaveAttribute(
            'aria-disabled',
            'false'
        );
        expect(screen.queryByText(/switch to/i)).not.toBeInTheDocument();
    });

    it('applies the system theme from the palette (DTT-242)', async () => {
        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Use system theme (light)'));
        open();

        expect(
            await screen.findByRole('option', { name: 'Use system theme (light)' })
        ).toHaveAttribute('aria-disabled', 'true');
        expect(localStorage.getItem('chronos-dark-mode')).toBe('system');
    });

    it('does not run or close on a disabled action', async () => {
        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Start selected task'));

        expect(window.api.tracking.start).not.toHaveBeenCalled();
        expect(screen.getByText('Focus search')).toBeInTheDocument();
    });

    it('wraps around when navigating past the top or bottom with the arrow keys', async () => {
        await renderPalette();
        open();

        const input = await screen.findByPlaceholderText('Search actions...');

        expect(screen.getByRole('option', { name: /Focus search/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );

        fireEvent.keyDown(input, { key: 'ArrowUp' });

        expect(screen.getByRole('option', { name: /Open profile menu/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );

        fireEvent.keyDown(input, { key: 'ArrowDown' });

        expect(screen.getByRole('option', { name: /Focus search/ })).toHaveAttribute(
            'aria-selected',
            'true'
        );
    });
});

describe('web app shortcuts (DTT-187)', () => {
    const TASK = {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null
    };

    beforeEach(() => {
        mockApi();
        window.api.tasks.list.mockResolvedValue({ ok: true, tasks: [TASK] });
        window.api.webApp = { openTimeEdit: vi.fn().mockResolvedValue({ ok: true }) };
        window.api.timeEntries = { openProject: vi.fn().mockResolvedValue(undefined) };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    async function selectFirstTask() {
        await renderPalette();

        await act(async () => {
            fireEvent.keyDown(window, { key: 'ArrowDown' });
        });
    }

    it("opens the selected task's edit-time page with e", async () => {
        await selectFirstTask();

        await act(async () => {
            fireEvent.keyDown(window, { key: 'e' });
        });

        expect(window.api.webApp.openTimeEdit).toHaveBeenCalledWith({
            organizationSlug: 'acme',
            taskId: 501
        });
        expect(window.api.timeEntries.openProject).not.toHaveBeenCalled();
    });

    it("opens the selected task's project page with c", async () => {
        await selectFirstTask();

        await act(async () => {
            fireEvent.keyDown(window, { key: 'c' });
        });

        expect(window.api.timeEntries.openProject).toHaveBeenCalledWith('acme', 7);
        expect(window.api.webApp.openTimeEdit).not.toHaveBeenCalled();
    });
});

describe('palette actions', () => {
    const TASK = {
        id: 501,
        title: 'Offline sync',
        project: { id: 7, name: 'Mobile App' },
        trackedSecondsToday: 0,
        lastTrackedAt: null,
        requestedBy: null
    };

    function tracking(status) {
        return {
            sessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
            organizationSlug: 'acme',
            task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
            status,
            startedAt: '2026-09-04T13:00:00.000Z',
            durationMs: 0,
            runningSince: null,
            syncState: 'synced',
            dailyBaselineMs: 0
        };
    }

    beforeEach(() => {
        mockApi();
        window.api.tasks.list.mockResolvedValue({ ok: true, tasks: [TASK] });
        window.api.tracking.pause = vi.fn().mockResolvedValue({ ok: true, tracking: null });
        window.api.tracking.resume = vi.fn().mockResolvedValue({ ok: true, tracking: null });
        window.api.webApp = { openTimeEdit: vi.fn().mockResolvedValue({ ok: true }) };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.removeItem('chronos-dark-mode');
        document.documentElement.classList.remove('dark');
    });

    it('switches to the light theme from the palette', async () => {
        localStorage.setItem('chronos-dark-mode', 'dark');

        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Use light theme'));

        expect(localStorage.getItem('chronos-dark-mode')).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    it('pauses the running task from the palette', async () => {
        window.api.tracking.getState.mockResolvedValue({
            ok: true,
            tracking: tracking('running')
        });

        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Pause current task'));

        await waitFor(() => expect(window.api.tracking.pause).toHaveBeenCalledTimes(1));
        expect(screen.queryByText('Focus search')).not.toBeInTheDocument();
    });

    it('resumes the paused task from the palette', async () => {
        window.api.tracking.getState.mockResolvedValue({
            ok: true,
            tracking: tracking('paused')
        });

        await renderPalette();
        open();

        fireEvent.click(await screen.findByText('Resume current task'));

        await waitFor(() => expect(window.api.tracking.resume).toHaveBeenCalledTimes(1));
    });

    it('starts the selected task from the palette', async () => {
        await renderPalette();

        await act(async () => {
            fireEvent.keyDown(window, { key: 'ArrowDown' });
        });

        open();

        fireEvent.click(await screen.findByText('Start selected task'));

        await waitFor(() => expect(window.api.tracking.start).toHaveBeenCalledTimes(1));
    });

    it.each(['Focus search', 'Toggle sidebar', 'Open profile menu'])(
        'closes the palette when %s is picked',
        async (label) => {
            await renderPalette();
            open();

            fireEvent.click(await screen.findByText(label));

            expect(screen.queryByText('Focus search')).not.toBeInTheDocument();
        }
    );
});
