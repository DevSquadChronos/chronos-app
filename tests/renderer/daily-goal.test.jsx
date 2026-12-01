import { describe, expect, it } from 'vitest';
import {
    dailyGoalPercent,
    isGoalCurrent,
    isWeekendGoal,
    msUntilGoalDayEnds
} from '@/renderer/lib/daily-goal';

function goal(numerator, denominator = 1) {
    return {
        date: '2026-12-11',
        timezone: 'UTC',
        goalSecondsNumerator: numerator,
        goalSecondsDenominator: denominator,
        displayMinutes: Math.round(numerator / denominator / 60)
    };
}

const WORKED_1H58M = (1 * 60 + 58) * 60_000;

describe('dailyGoalPercent', () => {
    it.each([
        ['an 8h default', goal(28800), 25],
        ['6h per workday', goal(21600), 33],
        ['a 120h month over 23 workdays', goal(432000, 23), 38]
    ])('measures 1h 58m against %s', (_label, dailyGoal, percent) => {
        expect(dailyGoalPercent(WORKED_1H58M, dailyGoal)).toBe(percent);
    });

    it('divides by the exact goal, not the minute-rounded label', () => {
        const dailyGoal = goal(3600, 23);

        expect(dailyGoal.displayMinutes).toBe(3);
        expect(dailyGoalPercent(60_000, dailyGoal)).toBe(Math.round((60 * 23 * 100) / 3600));
        expect(dailyGoalPercent(60_000, dailyGoal)).not.toBe(Math.round(100 / 3));
    });

    it('is zero when nothing was worked', () => {
        expect(dailyGoalPercent(0, goal(28800))).toBe(0);
    });

    it('reports the real percentage above the goal instead of capping it', () => {
        expect(dailyGoalPercent((9 * 60 + 36) * 60_000, goal(28800))).toBe(120);
    });

    it('reaches exactly 100 at the goal', () => {
        expect(dailyGoalPercent(8 * 3_600_000, goal(28800))).toBe(100);
    });
});

describe('isWeekendGoal', () => {
    it.each([
        ['2026-11-20', false],
        ['2026-11-21', true],
        ['2026-11-22', true],
        ['2026-11-23', false],
        ['2026-11-30', false],
        ['2026-12-01', false]
    ])('%s is a weekend: %s', (date, weekend) => {
        expect(isWeekendGoal({ ...goal(28800), date })).toBe(weekend);
    });
});

describe('isGoalCurrent', () => {
    const instant = new Date('2026-11-18T01:00:00Z');

    it('is current while the goal date is today in the goal timezone', () => {
        expect(
            isGoalCurrent({ ...goal(28800), date: '2026-11-18', timezone: 'UTC' }, instant)
        ).toBe(true);
        expect(
            isGoalCurrent(
                { ...goal(28800), date: '2026-11-18', timezone: 'Pacific/Auckland' },
                instant
            )
        ).toBe(true);
    });

    it('is not current once the day rolled over in the goal timezone', () => {
        expect(
            isGoalCurrent(
                { ...goal(28800), date: '2026-11-18', timezone: 'America/Sao_Paulo' },
                instant
            )
        ).toBe(false);
        expect(
            isGoalCurrent({ ...goal(28800), date: '2026-11-17', timezone: 'UTC' }, instant)
        ).toBe(false);
    });
});

describe('msUntilGoalDayEnds', () => {
    it('counts to the next midnight in the goal timezone', () => {
        expect(
            msUntilGoalDayEnds(
                { ...goal(28800), timezone: 'UTC' },
                new Date('2026-11-18T23:00:00Z')
            )
        ).toBe(3_600_000);
        expect(
            msUntilGoalDayEnds(
                { ...goal(28800), timezone: 'Asia/Kolkata' },
                new Date('2026-11-18T18:00:00Z')
            )
        ).toBe(1_800_000);
    });

    it('accounts for seconds already elapsed', () => {
        expect(
            msUntilGoalDayEnds(
                { ...goal(28800), timezone: 'UTC' },
                new Date('2026-11-18T23:59:30Z')
            )
        ).toBe(30_000);
    });
});
