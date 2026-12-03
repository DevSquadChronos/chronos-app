import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readLanguagePreference } from '@/renderer/lib/locale';
import en from '@/renderer/locales/en.json';
import es from '@/renderer/locales/es.json';
import pt from '@/renderer/locales/pt.json';

i18next.use(initReactI18next).init({
    resources: {
        en: { translation: en },
        pt: { translation: pt },
        es: { translation: es }
    },
    lng: readLanguagePreference(),
    fallbackLng: 'en',
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
    react: { useSuspense: false }
});

export default i18next;
