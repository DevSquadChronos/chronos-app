import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ShortcutsOverlay from '@/components/shortcuts/ShortcutsOverlay';
import { KEYBOARD_SHORTCUTS } from '@/lib/keyboard-shortcuts';

describe('ShortcutsOverlay', () => {
    afterEach(cleanup);

    it('lists every shortcut with its description when open', () => {
        render(<ShortcutsOverlay open={true} onOpenChange={vi.fn()} />);

        for (const shortcut of KEYBOARD_SHORTCUTS) {
            expect(screen.getByText(shortcut.description)).toBeInTheDocument();
        }
    });

    it('renders nothing when closed', () => {
        render(<ShortcutsOverlay open={false} onOpenChange={vi.fn()} />);

        expect(screen.queryByText(KEYBOARD_SHORTCUTS[0].description)).not.toBeInTheDocument();
    });
});
