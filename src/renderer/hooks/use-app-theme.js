import { useEffect } from 'react';
import { THEME_STORAGE_KEY, resolveDark } from '@/renderer/lib/color-scheme';

export default function useAppTheme(refreshKey) {
    useEffect(() => {
        const apply = () => document.documentElement.classList.toggle('dark', resolveDark());
        const handleStorage = (event) => {
            if (event.key === null || event.key === THEME_STORAGE_KEY) {
                apply();
            }
        };
        let media;

        try {
            media = window.matchMedia?.('(prefers-color-scheme: dark)');
        } catch {
            media = null;
        }

        apply();
        media?.addEventListener('change', apply);
        window.addEventListener('storage', handleStorage);

        return () => {
            media?.removeEventListener('change', apply);
            window.removeEventListener('storage', handleStorage);
        };
    }, [refreshKey]);
}
