import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/renderer/components/ui/radio-group';
import { useLocale } from '@/renderer/contexts/LocaleProvider';
import { SUPPORTED_LANGUAGES } from '@/renderer/lib/locale';

const OPTION_LABEL_KEYS = {
    en: 'English',
    pt: 'Português',
    es: 'Español'
};

export default function LanguageCard() {
    const { t } = useTranslation();
    const { language, setLanguage } = useLocale();

    return (
        <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">{t('Language')}</h3>
            <RadioGroup value={language} onValueChange={setLanguage} aria-label={t('Language')}>
                {SUPPORTED_LANGUAGES.map((value) => (
                    <div key={value} className="flex items-center gap-2">
                        <RadioGroupItem value={value} id={`language-${value}`} />
                        <label htmlFor={`language-${value}`} className="text-sm text-foreground">
                            {t(OPTION_LABEL_KEYS[value])}
                        </label>
                    </div>
                ))}
            </RadioGroup>
        </section>
    );
}
