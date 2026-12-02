import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import i18n from '@/renderer/lib/i18n';
import {
    SUPPORTED_LANGUAGES,
    readLanguagePreference,
    writeLanguagePreference
} from '@/renderer/lib/locale';

export function useLocaleState() {
    const [language, setLanguageState] = useState(readLanguagePreference);

    const setLanguage = useCallback((value) => {
        if (!SUPPORTED_LANGUAGES.includes(value)) {
            return;
        }

        writeLanguagePreference(value);
        i18n.changeLanguage(value);
        window.api?.language?.set(value);
        setLanguageState(value);
    }, []);

    useEffect(() => {
        window.api?.language?.set(readLanguagePreference());
    }, []);

    return { language, setLanguage };
}

export const LocaleContext = createContext(null);

export const LocaleProvider = LocaleContext.Provider;

export const useLocale = () => useContext(LocaleContext);
