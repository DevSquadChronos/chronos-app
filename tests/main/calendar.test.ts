import { describe, expect, it } from 'vitest';
import { isCalendarDate, localClock, localDate, localDayWindow } from '@/helpers/calendar';

describe('calendar', () => {
    it('knows real calendar dates', () => {
        expect(isCalendarDate('2026-11-09')).toBe(true);
        expect(isCalendarDate('2028-02-29')).toBe(true);
        expect(isCalendarDate('2026-02-29')).toBe(false);
        expect(isCalendarDate('2026-13-01')).toBe(false);
        expect(isCalendarDate('09/11/2026')).toBe(false);
    });

    it('builds the local day window the app uses for Today', () => {
        expect(localDayWindow('2026-11-09')).toEqual({
            from: new Date(2026, 10, 9).toISOString(),
            to: new Date(2026, 10, 10).toISOString()
        });
        expect(localDayWindow('2026-12-31').to).toBe(new Date(2027, 0, 1).toISOString());
    });

    it('reads the local date and clock of an instant', () => {
        const instant = new Date(2026, 10, 9, 22, 5);

        expect(localDate(instant)).toBe('2026-11-09');
        expect(localClock(instant.toISOString())).toBe('22:05');
    });
});
