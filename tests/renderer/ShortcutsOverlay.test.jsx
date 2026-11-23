import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ShortcutsOverlay from '@/renderer/components/shortcuts/ShortcutsOverlay';
import { KEYBOARD_SHORTCUTS } from '@/renderer/lib/keyboard-shortcuts';
import en from '@/renderer/locales/en.json';
import { WithTimerWorkspace, WithKeyboardShortcuts } from './test-utils/providers';

const descriptionOf = (shortcut) => en.shortcuts.descriptions[shortcut.id];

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
        <WithTimerWorkspace>
            <WithKeyboardShortcuts>
                <ShortcutsOverlay />
            </WithKeyboardShortcuts>
        </WithTimerWorkspace>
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
            expect(await screen.findByText(descriptionOf(shortcut))).toBeInTheDocument();
        }
    });

    it('renders nothing when closed', async () => {
        await renderOverlay();

        expect(screen.queryByText(descriptionOf(KEYBOARD_SHORTCUTS[0]))).not.toBeInTheDocument();
    });
});
