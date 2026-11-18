import { useEffect } from 'react';

export default function useFocusWhenSelected(ref, selected) {
    useEffect(() => {
        if (!selected) {
            return;
        }

        const activeElement = document.activeElement;
        const isTyping =
            activeElement?.tagName === 'INPUT' ||
            activeElement?.tagName === 'TEXTAREA' ||
            activeElement?.isContentEditable;

        if (isTyping) {
            return;
        }

        ref.current?.focus();
        ref.current?.scrollIntoView({ block: 'nearest' });
    }, [ref, selected]);
}
