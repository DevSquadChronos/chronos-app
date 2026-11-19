import { describe, expect, it } from 'vitest';
import { createArtificialDetector } from '@/main/services/suspicious-activity/artificial';
import type { ActivitySample, ArtificialDetection } from '@/main/types/suspicious-activity';

const START = Date.parse('2026-11-12T17:00:00Z');
const WINDOW_SECONDS = 60;

type Step = (second: number) => Partial<ActivitySample>;

function seconds(count: number, step: Step, from = 0): ActivitySample[] {
    let pointerX = 500;
    let pointerY = 500;

    return Array.from({ length: count }, (_, index) => {
        const second = from + index;
        const change = step(second);

        pointerX = change.pointerX ?? pointerX;
        pointerY = change.pointerY ?? pointerY;

        return {
            at: START + second * 1000,
            pointerX,
            pointerY,
            keystrokes: change.keystrokes ?? 0,
            clicks: change.clicks ?? 0,
            mouseMovements: change.mouseMovements ?? 0
        };
    });
}

function run(samples: ActivitySample[]): ArtificialDetection[] {
    const detector = createArtificialDetector();

    return samples.map((sample) => detector.addSample(sample)).filter((result) => result !== null);
}

function seeded(seed: number): () => number {
    let state = seed;

    return () => {
        state = (state * 1103515245 + 12345) % 2147483648;

        return state / 2147483648;
    };
}

const ONE_PIXEL_JIGGLE: Step = (second) =>
    second % 5 === 0 ? { pointerX: (second / 5) % 2 === 0 ? 501 : 500, mouseMovements: 1 } : {};

const SQUARE_PATTERN: Step = (second) => {
    if (second % 5 !== 0) {
        return {};
    }

    const corners = [
        [100, 100],
        [300, 100],
        [300, 300],
        [100, 300]
    ];
    const corner = corners[(second / 5) % 4];

    return { pointerX: corner[0], pointerY: corner[1], mouseMovements: 3 };
};

describe('artificial activity detector', () => {
    it('flags a one-pixel jiggler within one minute', () => {
        expect(run(seconds(WINDOW_SECONDS + 1, ONE_PIXEL_JIGGLE))).toEqual([
            { signal: 'pointer_jiggle', startedAt: START }
        ]);
    });

    it('flags an invisible jiggler that moves and returns between samples', () => {
        const invisible: Step = (second) => (second % 4 === 0 ? { mouseMovements: 2 } : {});

        expect(run(seconds(WINDOW_SECONDS + 1, invisible))).toEqual([
            { signal: 'pointer_jiggle', startedAt: START }
        ]);
    });

    it('flags a jiggler repeating a large pattern on a timer', () => {
        expect(run(seconds(WINDOW_SECONDS + 1, SQUARE_PATTERN))).toEqual([
            { signal: 'pointer_jiggle', startedAt: START }
        ]);
    });

    it('flags an auto-clicker clicking every second in the same spot', () => {
        expect(run(seconds(WINDOW_SECONDS + 1, () => ({ clicks: 1 })))).toEqual([
            { signal: 'regular_clicks', startedAt: START }
        ]);
    });

    it('flags an auto-clicker whose period drifts against the one-second sampling', () => {
        const drifting: Step = (second) => ({ clicks: second % 20 === 19 ? 0 : 1 });

        expect(run(seconds(WINDOW_SECONDS + 1, drifting))).toEqual([
            { signal: 'regular_clicks', startedAt: START }
        ]);
    });

    it('flags a slow auto-clicker on a fixed interval', () => {
        const slow: Step = (second) => (second % 3 === 0 ? { clicks: 1 } : {});

        expect(run(seconds(WINDOW_SECONDS + 1, slow))).toEqual([
            { signal: 'regular_clicks', startedAt: START }
        ]);
    });

    it('flags clicks cycling through fixed spots on a timer as a pointer pattern', () => {
        const cycling: Step = (second) => ({ clicks: 1, pointerX: 100 + (second % 7) * 150 });

        expect(run(seconds(WINDOW_SECONDS + 1, cycling))).toEqual([
            { signal: 'pointer_jiggle', startedAt: START }
        ]);
    });

    it('reports at most once per window while the pattern continues', () => {
        const results = run(seconds(150, ONE_PIXEL_JIGGLE));

        expect(results).toHaveLength(2);
        expect(results[1].startedAt - results[0].startedAt).toBeGreaterThanOrEqual(60_000);
    });

    it('does not flag normal work with typing', () => {
        const random = seeded(7);
        const working: Step = () => ({
            pointerX: Math.round(random() * 1400),
            pointerY: Math.round(random() * 900),
            mouseMovements: Math.round(random() * 40),
            keystrokes: random() < 0.3 ? Math.round(random() * 8) : 0,
            clicks: random() < 0.1 ? 1 : 0
        });

        expect(run(seconds(3600, working))).toEqual([]);
    });

    it('does not flag reading with a few random nudges', () => {
        const nudges = new Set([45, 190, 260, 410, 555]);
        const reading: Step = (second) =>
            nudges.has(second) ? { pointerX: 500 + second, mouseMovements: 4 } : {};

        expect(run(seconds(3600, reading))).toEqual([]);
    });

    it('does not flag a hand fidgeting on the mouse at irregular moments', () => {
        const random = seeded(3);
        const fidget: Step = () =>
            random() < 0.3
                ? {
                      pointerX: 500 + Math.round(random() * 6),
                      pointerY: 500 + Math.round(random() * 6),
                      mouseMovements: 1
                  }
                : {};

        expect(run(seconds(3600, fidget))).toEqual([]);
    });

    it('does not flag a video call with irregular pointer movement and no typing', () => {
        const random = seeded(11);
        const call: Step = () =>
            random() < 0.35
                ? {
                      pointerX: Math.round(200 + random() * 900),
                      pointerY: Math.round(150 + random() * 600),
                      mouseMovements: 1 + Math.round(random() * 30),
                      clicks: random() < 0.05 ? 1 : 0
                  }
                : {};

        expect(run(seconds(3600, call))).toEqual([]);
    });

    it('does not flag clicks at random places across the screen', () => {
        const random = seeded(5);
        const spread: Step = () => ({
            clicks: 1,
            pointerX: Math.round(random() * 1400),
            pointerY: Math.round(random() * 900),
            mouseMovements: 5
        });

        expect(run(seconds(WINDOW_SECONDS + 1, spread))).toEqual([]);
    });

    it('does not flag a jiggle pattern interrupted by typing', () => {
        const typing: Step = (second) =>
            second === 30 ? { keystrokes: 3 } : ONE_PIXEL_JIGGLE(second);

        expect(run(seconds(WINDOW_SECONDS + 1, typing))).toEqual([]);
    });

    it('starts over after a gap in the samples', () => {
        const samples = [...seconds(30, ONE_PIXEL_JIGGLE), ...seconds(40, ONE_PIXEL_JIGGLE, 40)];

        expect(run(samples)).toEqual([]);
    });

    it('starts the window at its first sample after a gap', () => {
        const samples = [
            ...seconds(20, ONE_PIXEL_JIGGLE),
            ...seconds(WINDOW_SECONDS + 1, ONE_PIXEL_JIGGLE, 30)
        ];

        expect(run(samples)).toEqual([{ signal: 'pointer_jiggle', startedAt: START + 30_000 }]);
    });

    it('forgets everything on reset', () => {
        const detector = createArtificialDetector();
        const samples = seconds(WINDOW_SECONDS + 1, ONE_PIXEL_JIGGLE);

        for (const sample of samples.slice(0, 55)) {
            detector.addSample(sample);
        }

        detector.reset();

        expect(samples.slice(55).map((sample) => detector.addSample(sample))).toEqual(
            Array(6).fill(null)
        );
    });
});
