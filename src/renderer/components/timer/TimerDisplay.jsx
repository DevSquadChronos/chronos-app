import { useTranslation } from 'react-i18next';
import { splitDuration } from '@/helpers/duration';

function pad(value) {
    return String(value).padStart(2, '0');
}

function spoken(t, { hours, minutes, seconds }) {
    const parts = [
        t('{{count}} hours', { count: hours }),
        t('{{count}} minutes', { count: minutes }),
        t('{{count}} seconds', { count: seconds })
    ];

    return t('{{duration}} elapsed', { duration: parts.join(', ') });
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
