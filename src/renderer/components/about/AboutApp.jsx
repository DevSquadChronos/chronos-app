import { ArrowUpRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ABOUT_CARD_WIDTH,
    ABOUT_MAX_HEIGHT,
    ABOUT_MIN_HEIGHT,
    ABOUT_SHADOW_INSET
} from '@/contracts/about';
import { Button } from '@/renderer/components/ui/button';
import useAppLocale from '@/renderer/hooks/use-app-locale';
import useAppTheme from '@/renderer/hooks/use-app-theme';
import aboutMark from '@/renderer/images/about-mark.png';
import devsquadLogo from '@/renderer/images/devsquad-logo.png';

export default function AboutApp() {
    const { t, i18n } = useTranslation();
    const [info, setInfo] = useState(null);
    const [actionFailed, setActionFailed] = useState(false);
    const cardRef = useRef(null);

    useAppTheme();
    useAppLocale();

    useEffect(() => {
        let active = true;

        window.api?.about
            ?.getInfo()
            .then((next) => {
                if (active) {
                    setInfo(next);
                }
            })
            .catch((error) => {
                console.error('[about] could not load the app info', error);
            });

        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        document.documentElement.lang = i18n.language;
        document.title = t('About Chronos');
    }, [i18n.language, t]);

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                window.close();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        const card = cardRef.current;

        if (!card) {
            return undefined;
        }

        const report = () => {
            const content = Math.ceil(card.getBoundingClientRect().height) + 2 * ABOUT_SHADOW_INSET;
            const height = Math.min(ABOUT_MAX_HEIGHT, Math.max(ABOUT_MIN_HEIGHT, content));

            window.api?.about?.setHeight(height).catch((error) => {
                console.error('[about] could not set the window height', error);
            });
        };
        const observer = new ResizeObserver(report);

        observer.observe(card);
        report();

        return () => observer.disconnect();
    }, []);

    const open = async (method) => {
        setActionFailed(false);

        try {
            await window.api.about[method]();
        } catch (error) {
            console.error(`[about] ${method} failed`, error);
            setActionFailed(true);
        }
    };

    return (
        <div style={{ padding: ABOUT_SHADOW_INSET }}>
            <div
                ref={cardRef}
                style={{ width: ABOUT_CARD_WIDTH }}
                role="dialog"
                aria-labelledby="about-title"
                className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_56px_-20px_rgba(14,23,42,0.35),0_2px_8px_-2px_rgba(14,23,42,0.08)]"
            >
                <div className="flex items-center justify-between pt-2 pr-2 pl-4 [-webkit-app-region:drag]">
                    <h1 id="about-title" className="text-sm font-medium text-muted-foreground">
                        {t('About Chronos')}
                    </h1>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('Close')}
                        className="rounded-full [-webkit-app-region:no-drag]"
                        onClick={() => window.close()}
                    >
                        <X aria-hidden="true" />
                    </Button>
                </div>
                <div className="flex flex-col items-center gap-2 px-8 pt-4 pb-6 text-center">
                    <div
                        role="img"
                        aria-label={t('Chronos logo')}
                        className="h-[62px] w-16 bg-card-foreground"
                        style={{
                            WebkitMask: `url(${aboutMark}) center / contain no-repeat`,
                            mask: `url(${aboutMark}) center / contain no-repeat`
                        }}
                    />
                    <p className="mt-1 text-[34px] leading-10 font-extrabold tracking-[-0.035em] text-card-foreground">
                        Chronos
                    </p>
                    <span className="font-mono text-xs leading-4 font-medium text-muted-foreground">
                        {info ? t('Version {{version}}', { version: info.version }) : '—'}
                    </span>
                    <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-border py-1.5 pr-3 pl-1.5 text-sm font-semibold text-card-foreground">
                        <img
                            src={devsquadLogo}
                            alt=""
                            aria-hidden="true"
                            className="block size-6 rounded-xl"
                        />
                        <span>{t('by DevSquad')}</span>
                    </div>
                </div>
                <div className="flex flex-col items-center gap-4 border-t border-border px-8 pt-5 pb-6 text-center">
                    {info && (
                        <p className="text-sm font-medium text-muted-foreground">
                            {t(
                                '© {{year}} DevSquad. Source available under Apache 2.0 with the Commons Clause.',
                                { year: info.year }
                            )}
                        </p>
                    )}
                    <div className="flex flex-wrap justify-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-full"
                            onClick={() => open('openLicense')}
                        >
                            {t('View license')}
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-full"
                            onClick={() => open('openSource')}
                        >
                            {t('Source code')}
                            <ArrowUpRight aria-hidden="true" />
                        </Button>
                    </div>
                    {actionFailed && (
                        <p role="alert" className="text-sm text-destructive">
                            {t('Could not open the link. Try again.')}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
