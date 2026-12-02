import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import i18n from '@/renderer/lib/i18n';
import {
    SUPPORTED_LANGUAGES,
    localeTag,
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
        document.documentElement.lang = localeTag(value);
        window.api?.language?.set(value);
        setLanguageState(value);
    }, []);

    useEffect(() => {
        const current = readLanguagePreference();

        document.documentElement.lang = localeTag(current);
        window.api?.language?.set(current);
    }, []);

    return { language, setLanguage };
}

export const LocaleContext = createContext(null);

export const LocaleProvider = LocaleContext.Provider;

export const useLocale = () => useContext(LocaleContext);
