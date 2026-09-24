import { formatCountdown } from '@/renderer/lib/utils';

const RING_SIZE = 176;
const RING_STROKE = 5;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = RING_CENTER - RING_STROKE;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export default function CountdownRing({ remainingMs, windowMs }) {
    const left = windowMs > 0 ? Math.min(1, Math.max(0, remainingMs / windowMs)) : 0;

    return (
        <div className="relative size-44">
            <svg
                className="size-full -rotate-90"
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
            >
                <circle
                    cx={RING_CENTER}
                    cy={RING_CENTER}
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth={RING_STROKE}
                    className="stroke-muted"
                />
                <circle
                    cx={RING_CENTER}
                    cy={RING_CENTER}
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={RING_LENGTH}
                    strokeDashoffset={RING_LENGTH * (1 - left)}
                    className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
                />
            </svg>

            <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-5xl font-light text-primary tabular-nums">
                    {formatCountdown(remainingMs)}
                </span>
            </div>
        </div>
    );
}
