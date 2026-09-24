import { useContext } from 'react';
import { KeyboardShortcutsContext } from '@/renderer/contexts/KeyboardShortcutsProvider';

export default function useKeyboardShortcutsContext() {
    const context = useContext(KeyboardShortcutsContext);

    if (!context) {
        throw new Error(
            'useKeyboardShortcutsContext must be used within a KeyboardShortcutsProvider'
        );
    }

    return context;
}
