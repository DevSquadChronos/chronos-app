import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import useKeyboardShortcuts from '@/hooks/use-keyboard-shortcuts';

function Harness(props) {
    const localSearchInputRef = useRef(null);

    useKeyboardShortcuts({
        visibleTaskIds: [],
        selectedTaskId: null,
        onSelectTask: vi.fn(),
        searchInputRef: localSearchInputRef,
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
        const searchInputRef = { current: { focus: vi.fn() } };
        render(<Harness searchInputRef={searchInputRef} />);

        press('/');

        expect(searchInputRef.current.focus).toHaveBeenCalled();
    });

    it('highlights the first task on ArrowDown when nothing is highlighted', () => {
        const onSelectTask = vi.fn();
        render(<Harness visibleTaskIds={[10, 20, 30]} onSelectTask={onSelectTask} />);

        press('ArrowDown');

        expect(onSelectTask).toHaveBeenCalledWith(10, 0);
    });

    it('wraps to the start of the list on ArrowDown from the last item', () => {
        const onSelectTask = vi.fn();
        render(
            <Harness
                visibleTaskIds={[10, 20, 30]}
                selectedTaskId={30}
                onSelectTask={onSelectTask}
            />
        );

        press('ArrowDown');

        expect(onSelectTask).toHaveBeenCalledWith(10, 0);
    });

    it('wraps to the end of the list on ArrowUp from the first item', () => {
        const onSelectTask = vi.fn();
        render(
            <Harness
                visibleTaskIds={[10, 20, 30]}
                selectedTaskId={10}
                onSelectTask={onSelectTask}
            />
        );

        press('ArrowUp');

        expect(onSelectTask).toHaveBeenCalledWith(30, 2);
    });

    it('does nothing on ArrowDown when the visible list is empty', () => {
        const onSelectTask = vi.fn();
        render(<Harness visibleTaskIds={[]} onSelectTask={onSelectTask} />);

        press('ArrowDown');

        expect(onSelectTask).not.toHaveBeenCalled();
    });

    it('keeps advancing through a list with a repeated id instead of getting stuck', () => {
        const ids = [10, 20, 10, 30];
        const onSelectTask = vi.fn();
        let selectedTaskId = null;

        const { rerender } = render(
            <Harness
                visibleTaskIds={ids}
                selectedTaskId={selectedTaskId}
                onSelectTask={onSelectTask}
            />
        );

        function pressAndRerender() {
            press('ArrowDown');
            selectedTaskId = onSelectTask.mock.calls.at(-1)[0];
            rerender(
                <Harness
                    visibleTaskIds={ids}
                    selectedTaskId={selectedTaskId}
                    onSelectTask={onSelectTask}
                />
            );
        }

        pressAndRerender();
        expect(selectedTaskId).toBe(10);

        pressAndRerender();
        expect(selectedTaskId).toBe(20);

        pressAndRerender();
        expect(selectedTaskId).toBe(10);

        pressAndRerender();
        expect(selectedTaskId).toBe(30);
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
        const onSelectTask = vi.fn();
        render(
            <Harness
                visibleTaskIds={[10, 20]}
                onSelectTask={onSelectTask}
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

        press('ArrowDown');

        expect(onSelectTask).toHaveBeenCalledWith(10, 0);
    });

    it('suppresses list/tracking shortcuts while the command palette is open', () => {
        const onSelectTask = vi.fn();
        const onOpenTaskCreate = vi.fn();
        render(
            <Harness
                isCommandPaletteOpen={true}
                visibleTaskIds={[10, 20]}
                onSelectTask={onSelectTask}
                onOpenTaskCreate={onOpenTaskCreate}
            />
        );

        press('ArrowDown');
        press('c');

        expect(onSelectTask).not.toHaveBeenCalled();
        expect(onOpenTaskCreate).not.toHaveBeenCalled();
    });

    it('does not fire "/" or other shortcuts while typing in a text input', () => {
        const onOpenTaskCreate = vi.fn();
        const searchInputRef = { current: { focus: vi.fn() } };
        render(<Harness onOpenTaskCreate={onOpenTaskCreate} searchInputRef={searchInputRef} />);

        const input = document.querySelector('[data-testid="text-input"]');
        input.focus();

        press('/');
        press('c');

        expect(searchInputRef.current.focus).not.toHaveBeenCalled();
        expect(onOpenTaskCreate).not.toHaveBeenCalled();
    });
});
