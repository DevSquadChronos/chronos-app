import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { KEYBOARD_SHORTCUTS } from '@/lib/keyboard-shortcuts';

export default function ShortcutsOverlay({ open, onOpenChange }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Keyboard shortcuts</DialogTitle>
                </DialogHeader>

                <ul className="flex flex-col gap-2">
                    {KEYBOARD_SHORTCUTS.map((shortcut) => (
                        <li
                            key={shortcut.id}
                            className="flex items-center justify-between gap-4 text-sm"
                        >
                            <span className="text-muted-foreground">{shortcut.description}</span>
                            <span className="flex gap-1">
                                {shortcut.keys.map((key) => (
                                    <kbd
                                        key={key}
                                        className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs"
                                    >
                                        {key}
                                    </kbd>
                                ))}
                            </span>
                        </li>
                    ))}
                </ul>
            </DialogContent>
        </Dialog>
    );
}
