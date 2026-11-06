import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import useKeyboardShortcuts from '@/renderer/hooks/use-keyboard-shortcuts';

function Harness(props) {
    useKeyboardShortcuts({
        selectedTaskId: null,
        onNavigateTask: vi.fn(),
        onFocusSearch: vi.fn(),
        tracking: null,
        onStart: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onOpenTimeEdit: vi.fn(),
        onOpenTaskCreate: vi.fn(),
        onToggleSidebar: vi.fn(),
        onOpenProfileMenu: vi.fn(),
        isCommandPaletteOpen: false,
        onCommandPaletteOpenChange: vi.fn(),
        isShortcutsOverlayOpen: false,
        onShortcutsOverlayOpenChange: vi.fn(),
        ...props
    });

    return <input aria-label="other input" data-testid="text-input" />;
}

function press(key, options = {}) {
    fireEvent.keyDown(window, { key, ...options });
}

describe('useKeyboardShortcuts', () => {
    afterEach(cleanup);

    it('focuses the search input on "/"', () => {
        const onFocusSearch = vi.fn();
        render(<Harness onFocusSearch={onFocusSearch} />);

        press('/');

        expect(onFocusSearch).toHaveBeenCalled();
    });

    it('navigates down on ArrowDown, preventing default when a task was reached', () => {
        const onNavigateTask = vi.fn().mockReturnValue(true);
        render(<Harness onNavigateTask={onNavigateTask} />);

        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
        const preventDefault = vi.spyOn(event, 'preventDefault');
        fireEvent(window, event);

        expect(onNavigateTask).toHaveBeenCalledWith('down');
        expect(preventDefault).toHaveBeenCalled();
    });

    it('navigates up on ArrowUp', () => {
        const onNavigateTask = vi.fn().mockReturnValue(true);
        render(<Harness onNavigateTask={onNavigateTask} />);

        press('ArrowUp');

        expect(onNavigateTask).toHaveBeenCalledWith('up');
    });

    it('leaves default behavior alone when there is nothing to navigate to', () => {
        const onNavigateTask = vi.fn().mockReturnValue(false);
        render(<Harness onNavigateTask={onNavigateTask} />);

        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
        const preventDefault = vi.spyOn(event, 'preventDefault');
        fireEvent(window, event);

        expect(preventDefault).not.toHaveBeenCalled();
    });

    it('starts tracking the highlighted task on Enter when nothing is tracking', () => {
        const onStart = vi.fn();
        render(<Harness selectedTaskId={10} tracking={null} onStart={onStart} />);

        press('Enter');

        expect(onStart).toHaveBeenCalled();
    });

    it('also calls onStart on Enter when a different task is already tracking, to let it switch', () => {
        const onStart = vi.fn();
        render(
            <Harness
                selectedTaskId={10}
                tracking={{ status: 'running', task: { id: 20 } }}
                onStart={onStart}
            />
        );

        press('Enter');

        expect(onStart).toHaveBeenCalled();
    });

    it('does nothing on Enter when nothing is highlighted', () => {
        const onStart = vi.fn();
        render(<Harness selectedTaskId={null} onStart={onStart} />);

        press('Enter');

        expect(onStart).not.toHaveBeenCalled();
    });

    it('keeps Enter from also clicking the focused task row, so the task starts once (DTT-204)', () => {
        const onStart = vi.fn();
        render(<Harness selectedTaskId={42} onStart={onStart} />);

        const event = new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true
        });
        fireEvent(window, event);

        expect(onStart).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
    });

    it('never starts tracking while the highlight moves (DTT-204)', () => {
        const onStart = vi.fn();
        render(
            <Harness
                selectedTaskId={42}
                onStart={onStart}
                onNavigateTask={vi.fn().mockReturnValue(true)}
            />
        );

        press('ArrowDown');
        press('ArrowUp');

        expect(onStart).not.toHaveBeenCalled();
    });

    it('pauses a running session on Space', () => {
        const onPause = vi.fn();
        render(<Harness tracking={{ status: 'running', task: { id: 10 } }} onPause={onPause} />);

        press(' ');

        expect(onPause).toHaveBeenCalled();
    });

    it('resumes a paused session on Space', () => {
        const onResume = vi.fn();
        render(<Harness tracking={{ status: 'paused', task: { id: 10 } }} onResume={onResume} />);

        press(' ');

        expect(onResume).toHaveBeenCalled();
    });

    it('does nothing on Space when nothing is tracking', () => {
        const onPause = vi.fn();
        const onResume = vi.fn();
        render(<Harness tracking={null} onPause={onPause} onResume={onResume} />);

        press(' ');

        expect(onPause).not.toHaveBeenCalled();
        expect(onResume).not.toHaveBeenCalled();
    });

    it('opens the time-edit page on "e" when a task is highlighted', () => {
        const onOpenTimeEdit = vi.fn();
        render(<Harness selectedTaskId={10} onOpenTimeEdit={onOpenTimeEdit} />);

        press('e');

        expect(onOpenTimeEdit).toHaveBeenCalled();
    });

    it('does nothing on "e" when no task is highlighted or tracked', () => {
        const onOpenTimeEdit = vi.fn();
        render(<Harness selectedTaskId={null} tracking={null} onOpenTimeEdit={onOpenTimeEdit} />);

        press('e');

        expect(onOpenTimeEdit).not.toHaveBeenCalled();
    });

    it('opens the task-creation page on "c" unconditionally', () => {
        const onOpenTaskCreate = vi.fn();
        render(<Harness onOpenTaskCreate={onOpenTaskCreate} />);

        press('c');

        expect(onOpenTaskCreate).toHaveBeenCalled();
    });

    it('opens the profile menu on "p" unconditionally', () => {
        const onOpenProfileMenu = vi.fn();
        render(<Harness onOpenProfileMenu={onOpenProfileMenu} />);

        press('p');

        expect(onOpenProfileMenu).toHaveBeenCalled();
    });

    it('does not fire the "c" shortcut when held with Cmd/Ctrl (e.g. Cmd+C to copy)', () => {
        const onOpenTaskCreate = vi.fn();
        render(<Harness onOpenTaskCreate={onOpenTaskCreate} />);

        press('c', { metaKey: true });
        press('c', { ctrlKey: true });

        expect(onOpenTaskCreate).not.toHaveBeenCalled();
    });

    it('opens the command palette on Cmd/Ctrl+K and closes it on a repeat press', () => {
        const onCommandPaletteOpenChange = vi.fn();
        const { rerender } = render(
            <Harness
                isCommandPaletteOpen={false}
                onCommandPaletteOpenChange={onCommandPaletteOpenChange}
            />
        );

        press('k', { metaKey: true });
        expect(onCommandPaletteOpenChange).toHaveBeenCalledWith(true);

        rerender(
            <Harness
                isCommandPaletteOpen={true}
                onCommandPaletteOpenChange={onCommandPaletteOpenChange}
            />
        );
        press('k', { ctrlKey: true });
        expect(onCommandPaletteOpenChange).toHaveBeenCalledWith(false);
    });

    it('opens the shortcuts overlay on "?" and closes it on a repeat press', () => {
        const onShortcutsOverlayOpenChange = vi.fn();
        const { rerender } = render(
            <Harness
                isShortcutsOverlayOpen={false}
                onShortcutsOverlayOpenChange={onShortcutsOverlayOpenChange}
            />
        );

        press('?');
        expect(onShortcutsOverlayOpenChange).toHaveBeenCalledWith(true);

        rerender(
            <Harness
                isShortcutsOverlayOpen={true}
                onShortcutsOverlayOpenChange={onShortcutsOverlayOpenChange}
            />
        );
        press('?');
        expect(onShortcutsOverlayOpenChange).toHaveBeenCalledWith(false);
    });

    it('closes an open command palette or shortcuts overlay on Escape', () => {
        const onCommandPaletteOpenChange = vi.fn();
        render(
            <Harness
                isCommandPaletteOpen={true}
                onCommandPaletteOpenChange={onCommandPaletteOpenChange}
            />
        );

        press('Escape');

        expect(onCommandPaletteOpenChange).toHaveBeenCalledWith(false);
    });

    it('blurs a focused text input on Escape so navigation resumes, without touching either overlay', () => {
        const onCommandPaletteOpenChange = vi.fn();
        const onShortcutsOverlayOpenChange = vi.fn();
        render(
            <Harness
                onCommandPaletteOpenChange={onCommandPaletteOpenChange}
                onShortcutsOverlayOpenChange={onShortcutsOverlayOpenChange}
            />
        );

        const input = document.querySelector('[data-testid="text-input"]');
        input.focus();
        expect(document.activeElement).toBe(input);

        press('Escape');

        expect(document.activeElement).not.toBe(input);
        expect(onCommandPaletteOpenChange).not.toHaveBeenCalled();
        expect(onShortcutsOverlayOpenChange).not.toHaveBeenCalled();
    });

    it('suppresses tracking shortcuts while the command palette is open', () => {
        const onOpenTaskCreate = vi.fn();
        render(<Harness isCommandPaletteOpen={true} onOpenTaskCreate={onOpenTaskCreate} />);

        press('c');

        expect(onOpenTaskCreate).not.toHaveBeenCalled();
    });

    it('does not fire "/" or other shortcuts while typing in a text input', () => {
        const onOpenTaskCreate = vi.fn();
        const onFocusSearch = vi.fn();
        render(<Harness onOpenTaskCreate={onOpenTaskCreate} onFocusSearch={onFocusSearch} />);

        const input = document.querySelector('[data-testid="text-input"]');
        input.focus();

        press('/');
        press('c');

        expect(onFocusSearch).not.toHaveBeenCalled();
        expect(onOpenTaskCreate).not.toHaveBeenCalled();
    });
});
