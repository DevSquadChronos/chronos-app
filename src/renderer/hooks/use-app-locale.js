import { useEffect } from 'react';
import i18n from '@/renderer/lib/i18n';
import { LANGUAGE_STORAGE_KEY, readLanguagePreference } from '@/renderer/lib/locale';

export default function useAppLocale() {
    useEffect(() => {
        const apply = () => i18n.changeLanguage(readLanguagePreference());
        const handleStorage = (event) => {
            if (event.key === null || event.key === LANGUAGE_STORAGE_KEY) {
                apply();
            }
        };

        apply();
        window.addEventListener('storage', handleStorage);

        return () => window.removeEventListener('storage', handleStorage);
    }, []);
}
