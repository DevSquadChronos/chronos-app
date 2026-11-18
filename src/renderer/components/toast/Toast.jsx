import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/renderer/lib/utils';

const TONES = {
    neutral: { icon: Info, accent: 'text-indigo-600 dark:text-indigo-300', bar: 'bg-indigo-500' },
    success: { icon: CircleCheck, accent: 'text-mint-600', bar: 'bg-mint-600' },
    warning: { icon: TriangleAlert, accent: 'text-warning-solid', bar: 'bg-warning-solid' }
};

export default function Toast({
    tone = 'neutral',
    icon,
    title,
    body,
    action,
    duration,
    onDismiss
}) {
    const { t } = useTranslation();
    const palette = TONES[tone] ?? TONES.neutral;
    const Icon = icon ?? palette.icon;
    const pill = !body;
    const [hovered, setHovered] = useState(false);
    const remainingRef = useRef(duration);

    useEffect(() => {
        if (!duration || hovered) {
            return undefined;
        }

        const startedAt = Date.now();
        const timer = setTimeout(onDismiss, remainingRef.current);

        return () => {
            clearTimeout(timer);
            remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt));
        };
    }, [duration, hovered, onDismiss]);

    return (
        <div
            role="status"
            aria-live="polite"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            className={cn(
                'pointer-events-auto relative flex w-fit max-w-[480px] min-w-[280px] gap-3 overflow-hidden border bg-popover/95 text-popover-foreground shadow-popup backdrop-blur-md animate-in fade-in-0 slide-in-from-top-2',
                pill
                    ? 'h-10 items-center rounded-full pr-2 pl-4'
                    : 'items-start rounded-2xl py-3 pr-3 pl-4'
            )}
        >
            <Icon aria-hidden="true" className={cn('size-[18px] shrink-0', palette.accent)} />

            <div
                className={cn(
                    'flex min-w-0 flex-1',
                    pill ? 'flex-row items-center gap-3' : 'flex-col gap-0.5'
                )}
            >
                <p className={cn('text-sm font-semibold', pill && 'whitespace-nowrap')}>{title}</p>
                {body && <p className="text-xs text-pretty text-muted-foreground">{body}</p>}
                {action && (
                    <div className={cn('flex gap-2', !pill && 'mt-1')}>
                        <button
                            type="button"
                            onClick={action.onClick}
                            className="cursor-pointer rounded-md text-sm font-semibold text-indigo-600 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:text-indigo-300"
                        >
                            {action.label}
                        </button>
                    </div>
                )}
            </div>

            <button
                type="button"
                aria-label={t('toast.dismiss')}
                onClick={onDismiss}
                className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
                <X aria-hidden="true" className="size-4" />
            </button>

            {duration > 0 && (
                <span
                    aria-hidden="true"
                    className={cn('absolute bottom-0 left-0 h-0.5 w-full origin-left', palette.bar)}
                    style={{
                        animation: `toast-drain ${duration}ms linear both`,
                        animationPlayState: hovered ? 'paused' : 'running'
                    }}
                />
            )}
        </div>
    );
}
