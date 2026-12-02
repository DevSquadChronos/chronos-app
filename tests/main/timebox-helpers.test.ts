import { describe, expect, it } from 'vitest';
import type { Timebox } from '@/contracts/timebox';
import {
    TIMEBOX_LIMIT_OPTIONS_MIN,
    TIMEBOX_WARNING_MS,
    formatTimeboxMinutes,
    timeboxAlertText,
    timeboxLeftLabel,
    timeboxLeftMs,
    timeboxUsedMs
} from '@/helpers/timebox';
import type { TimeboxTranslate } from '@/helpers/timebox';
import { en } from '@/main/i18n/en';

const MINUTE = 60_000;

const t: TimeboxTranslate = (key, params = {}) =>
    (en[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
        String(params[name] ?? '')
    );

function timebox(overrides: Partial<Timebox> = {}): Timebox {
    return {
        taskId: 1,
        limitSeconds: 10_800,
        counts: 'today',
        onLimit: 'notify',
        warnBeforeLimit: true,
        warningSent: false,
        limitSent: false,
        ...overrides
    };
}

describe('timebox helpers', () => {
    it('counts only today for a Today timebox', () => {
        expect(
            timeboxUsedMs(timebox(), {
                todayMs: 106 * MINUTE,
                trackedSecondsToday: 100 * 60,
                trackedSecondsAllTime: 900 * 60
            })
        ).toBe(106 * MINUTE);
    });

    it('adds the time before today for an All time timebox', () => {
        expect(
            timeboxUsedMs(timebox({ counts: 'all_time' }), {
                todayMs: 10 * MINUTE,
                trackedSecondsToday: 5 * 60,
                trackedSecondsAllTime: 95 * 60
            })
        ).toBe(100 * MINUTE);
    });

    it('never counts negative time before today when the all-time figure lags', () => {
        expect(
            timeboxUsedMs(timebox({ counts: 'all_time' }), {
                todayMs: 10 * MINUTE,
                trackedSecondsToday: 30 * 60,
                trackedSecondsAllTime: 20 * 60
            })
        ).toBe(10 * MINUTE);
    });

    it('computes time left and time over', () => {
        expect(timeboxLeftMs(timebox(), 106 * MINUTE)).toBe(74 * MINUTE);
        expect(timeboxLeftMs(timebox({ limitSeconds: 5_400 }), 106 * MINUTE)).toBe(-16 * MINUTE);
    });

    it.each([
        [180, '3h'],
        [65, '1h 05m'],
        [45, '45m'],
        [0, '0m'],
        [-5, '0m'],
        [89.6, '1h 30m']
    ])('formats %s minutes as %s', (minutes, label) => {
        expect(formatTimeboxMinutes(minutes)).toBe(label);
    });

    it('labels time left and time over', () => {
        expect(timeboxLeftLabel(74 * MINUTE, t)).toBe('1h 14m left');
        expect(timeboxLeftLabel(-16 * MINUTE, t)).toBe('16m over');
        expect(timeboxLeftLabel(0, t)).toBe('0m over');
        expect(timeboxLeftLabel(30_000, t)).toBe('1m left');
    });

    it('exposes the warning lead and the prototype limit options', () => {
        expect(TIMEBOX_WARNING_MS).toBe(600_000);
        expect(TIMEBOX_LIMIT_OPTIONS_MIN).toEqual([15, 30, 45, 60, 90, 120, 180, 240, 360, 480]);
    });

    describe('timeboxAlertText', () => {
        const alert = {
            organizationSlug: 'atlas',
            taskId: 42,
            taskTitle: 'Design system audit',
            limitSeconds: 5400,
            kind: 'warning' as const,
            paused: false
        };

        it('words the 10-minute warning', () => {
            expect(timeboxAlertText(alert, t)).toEqual({
                title: '10 minutes left',
                body: 'Design system audit · 1h 30m timebox'
            });
        });

        it('words the limit while the timer keeps running', () => {
            expect(timeboxAlertText({ ...alert, kind: 'limit' }, t)).toEqual({
                title: 'Timebox reached',
                body: 'Design system audit · 1h 30m · Timer still running'
            });
        });

        it('words the limit once the timer paused', () => {
            expect(timeboxAlertText({ ...alert, kind: 'limit', paused: true }, t)).toEqual({
                title: 'Timebox reached',
                body: 'Design system audit · 1h 30m · Timer paused'
            });
        });
    });
});
