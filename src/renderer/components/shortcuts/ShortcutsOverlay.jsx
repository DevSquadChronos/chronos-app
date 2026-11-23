import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/renderer/components/ui/dialog';
import { useKeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';
import { KEYBOARD_SHORTCUTS } from '@/renderer/lib/keyboard-shortcuts';

export default function ShortcutsOverlay() {
    const { t } = useTranslation();
    const { isShortcutsOverlayOpen, setIsShortcutsOverlayOpen } = useKeyboardShortcutsContext();

    return (
        <Dialog open={isShortcutsOverlayOpen} onOpenChange={setIsShortcutsOverlayOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t('shortcuts.title')}</DialogTitle>
                </DialogHeader>

                <ul className="flex flex-col gap-2">
                    {KEYBOARD_SHORTCUTS.map((shortcut) => (
                        <li
                            key={shortcut.id}
                            className="flex items-center justify-between gap-4 text-sm"
                        >
                            <span className="text-muted-foreground">
                                {t(`shortcuts.descriptions.${shortcut.id}`)}
                            </span>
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
