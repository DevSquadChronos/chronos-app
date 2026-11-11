import { splitDuration } from '@/helpers/duration';

function pad(value) {
    return String(value).padStart(2, '0');
}

function spoken({ hours, minutes, seconds }) {
    const parts = [
        [hours, 'hour'],
        [minutes, 'minute'],
        [seconds, 'second']
    ].map(([value, unit]) => `${value} ${unit}${value === 1 ? '' : 's'}`);

    return `${parts.join(', ')} elapsed`;
}

export default function TimerDisplay({ ms = 0 }) {
    const parts = splitDuration(ms);

    return (
        <div
            role="timer"
            aria-label={spoken(parts)}
            className="flex items-baseline justify-center font-mono tabular-nums"
        >
            <span className="text-7xl leading-none font-extrabold tracking-[-0.04em] text-ink">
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
