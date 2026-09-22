import { splitDuration } from '../../../helpers/duration';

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
    const segments = [pad(parts.hours), pad(parts.minutes), pad(parts.seconds)];

    return (
        <div
            role="timer"
            aria-label={spoken(parts)}
            className="flex items-center justify-center text-6xl leading-none font-bold tracking-tight tabular-nums sm:text-7xl"
        >
            {segments.map((segment, index) => (
                <span key={segment + index} className="contents">
                    {index > 0 && <span className="px-1 text-muted-foreground">:</span>}
                    <span>{segment}</span>
                </span>
            ))}
        </div>
    );
}
