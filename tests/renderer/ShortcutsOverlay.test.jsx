import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import { KEYBOARD_SHORTCUTS } from '@/renderer/lib/keyboard-shortcuts';
import TimerWorkspaceProvider from '@/renderer/contexts/TimerWorkspaceProvider';
import KeyboardShortcutsProvider from '@/renderer/contexts/KeyboardShortcutsProvider';

function mockApi() {
    window.api = {
        organizations: { list: vi.fn().mockResolvedValue({ ok: true, organizations: [] }) },
        tasks: { list: vi.fn().mockResolvedValue({ ok: true, tasks: [] }) },
        tracking: {
            getState: vi.fn().mockResolvedValue({ ok: true, tracking: null }),
            onStateChanged: vi.fn(() => () => {})
        }
    };
}

async function renderOverlay() {
    const result = render(
        <TimerWorkspaceProvider>
            <KeyboardShortcutsProvider>
                <ShortcutsOverlay />
            </KeyboardShortcutsProvider>
        </TimerWorkspaceProvider>
    );

    await act(async () => {});

    return result;
}

function open() {
    fireEvent.keyDown(window, { key: '?' });
}

describe('ShortcutsOverlay', () => {
    beforeEach(() => mockApi());

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('lists every shortcut with its description once opened', async () => {
        await renderOverlay();

        open();

        for (const shortcut of KEYBOARD_SHORTCUTS) {
            expect(await screen.findByText(shortcut.description)).toBeInTheDocument();
        }
    });

    it('renders nothing when closed', async () => {
        await renderOverlay();

        expect(screen.queryByText(KEYBOARD_SHORTCUTS[0].description)).not.toBeInTheDocument();
    });
});
