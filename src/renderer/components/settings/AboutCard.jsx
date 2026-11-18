import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function AboutCard() {
    const { t } = useTranslation();
    const [info, setInfo] = useState(null);

    useEffect(() => {
        let active = true;

        window.api?.getAppInfo().then((next) => {
            if (active) {
                setInfo(next);
            }
        });

        return () => {
            active = false;
        };
    }, []);

    return (
        <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">{t('settings.about.title')}</h3>
            <dl className="space-y-1 text-sm">
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{t('settings.about.name')}</dt>
                    <dd className="text-foreground">{info?.name ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{t('settings.about.version')}</dt>
                    <dd className="text-foreground">{info?.version ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{t('settings.about.copyright')}</dt>
                    <dd className="text-foreground">{info?.copyright ?? '—'}</dd>
                </div>
            </dl>
        </section>
    );
}
