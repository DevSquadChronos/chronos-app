import {
    ARTIFICIAL_ACTIVE_BUCKETS,
    ARTIFICIAL_BUCKET_MS,
    ARTIFICIAL_CONSTANT_CLICK_RATIO,
    ARTIFICIAL_MAX_BOX_POINTS,
    ARTIFICIAL_MAX_DISTINCT_STEPS,
    ARTIFICIAL_MAX_GAP_MS,
    ARTIFICIAL_MAX_INTERVAL_CV,
    ARTIFICIAL_MIN_EVENT_SAMPLES,
    ARTIFICIAL_WINDOW_MS
} from '@/main/constants/suspicious-activity';
import { ARTIFICIAL_SIGNAL } from '@/main/types/suspicious-activity';
import type {
    ActivitySample,
    ArtificialDetection,
    ArtificialSignal
} from '@/main/types/suspicious-activity';

export interface ArtificialDetector {
    addSample(sample: ActivitySample): ArtificialDetection | null;
    reset(): void;
}

function fitsInSmallBox(samples: ActivitySample[]): boolean {
    const xs = samples.map((sample) => sample.pointerX);
    const ys = samples.map((sample) => sample.pointerY);

    return (
        Math.max(...xs) - Math.min(...xs) <= ARTIFICIAL_MAX_BOX_POINTS &&
        Math.max(...ys) - Math.min(...ys) <= ARTIFICIAL_MAX_BOX_POINTS
    );
}

function isRegular(times: number[]): boolean {
    const intervals = times.slice(1).map((time, index) => time - times[index]);

    if (intervals.length < 2) {
        return false;
    }

    const mean = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
    const variance =
        intervals.reduce((sum, interval) => sum + (interval - mean) ** 2, 0) / intervals.length;

    return mean > 0 && Math.sqrt(variance) / mean <= ARTIFICIAL_MAX_INTERVAL_CV;
}

function distinctSteps(samples: ActivitySample[]): number {
    const steps = new Set<string>();

    samples.forEach((sample, index) => {
        if (index === 0) {
            return;
        }

        const dx = Math.round(sample.pointerX - samples[index - 1].pointerX);
        const dy = Math.round(sample.pointerY - samples[index - 1].pointerY);

        if (dx !== 0 || dy !== 0) {
            steps.add(`${dx}:${dy}`);
        }
    });

    return steps.size;
}

function pointerMoves(samples: ActivitySample[]): ActivitySample[] {
    return samples.filter(
        (sample, index) =>
            sample.mouseMovements > 0 ||
            (index > 0 &&
                (sample.pointerX !== samples[index - 1].pointerX ||
                    sample.pointerY !== samples[index - 1].pointerY))
    );
}

function activeBuckets(samples: ActivitySample[], start: number): number {
    const lastBucket = ARTIFICIAL_WINDOW_MS / ARTIFICIAL_BUCKET_MS - 1;
    const buckets = new Set(
        samples.map((sample) =>
            Math.min(Math.floor((sample.at - start) / ARTIFICIAL_BUCKET_MS), lastBucket)
        )
    );

    return buckets.size;
}

function evaluate(samples: ActivitySample[]): ArtificialSignal | null {
    const start = samples[0].at;
    const smallBox = fitsInSmallBox(samples);
    const moves = pointerMoves(samples);

    if (
        moves.length >= ARTIFICIAL_MIN_EVENT_SAMPLES &&
        activeBuckets(moves, start) >= ARTIFICIAL_ACTIVE_BUCKETS &&
        isRegular(moves.map((sample) => sample.at)) &&
        (smallBox || distinctSteps(samples) <= ARTIFICIAL_MAX_DISTINCT_STEPS)
    ) {
        return ARTIFICIAL_SIGNAL.POINTER_JIGGLE;
    }

    const clicks = samples.filter((sample) => sample.clicks > 0);

    if (
        clicks.length >= ARTIFICIAL_MIN_EVENT_SAMPLES &&
        smallBox &&
        (clicks.length / samples.length >= ARTIFICIAL_CONSTANT_CLICK_RATIO ||
            isRegular(clicks.map((sample) => sample.at)))
    ) {
        return ARTIFICIAL_SIGNAL.REGULAR_CLICKS;
    }

    return null;
}

export function createArtificialDetector(): ArtificialDetector {
    let samples: ActivitySample[] = [];

    return {
        addSample(sample) {
            const last = samples.at(-1);

            if (last && sample.at - last.at > ARTIFICIAL_MAX_GAP_MS) {
                samples = [];
            }

            if (sample.keystrokes > 0) {
                samples = [];

                return null;
            }

            samples.push(sample);

            if (sample.at - samples[0].at < ARTIFICIAL_WINDOW_MS) {
                return null;
            }

            const signal = evaluate(samples);

            if (signal) {
                const startedAt = samples[0].at;

                samples = [];

                return { signal, startedAt };
            }

            while (sample.at - samples[0].at >= ARTIFICIAL_WINDOW_MS) {
                samples.shift();
            }

            return null;
        },
        reset() {
            samples = [];
        }
    };
}
