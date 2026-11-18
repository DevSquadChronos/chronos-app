import { useTranslation } from 'react-i18next';
import { splitDuration } from '@/helpers/duration';

function pad(value) {
    return String(value).padStart(2, '0');
}

function spoken(t, { hours, minutes, seconds }) {
    const parts = [
        t('timer.display.hours', { count: hours }),
        t('timer.display.minutes', { count: minutes }),
        t('timer.display.seconds', { count: seconds })
    ];

    return t('timer.display.elapsedAria', { duration: parts.join(', ') });
}

export default function TimerDisplay({ ms = 0 }) {
    const { t } = useTranslation();
    const parts = splitDuration(ms);

    return (
        <div
            role="timer"
            aria-label={spoken(t, parts)}
            className="flex items-baseline justify-center tabular-nums"
        >
            <span className="text-7xl leading-none font-extrabold tracking-[-0.03em] text-ink">
                {pad(parts.hours)}
                <span className="text-ink-muted">:</span>
                {pad(parts.minutes)}
            </span>
            <span className="text-[40px] leading-none font-semibold text-ink-muted">
                :{pad(parts.seconds)}
            </span>
        </div>
    );
}
