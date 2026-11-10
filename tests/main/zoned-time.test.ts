import { describe, expect, it } from 'vitest';
import {
    isCalendarDate,
    isValidTimeZone,
    zonedClock,
    zonedDate,
    zonedDayWindow,
    zonedInstant
} from '@/helpers/zoned-time';

describe('zoned time', () => {
    it('turns a wall clock time in a zone into the right instant', () => {
        expect(zonedInstant('2026-09-15', '22:00', 'America/Sao_Paulo')).toBe(
            '2026-09-16T01:00:00.000Z'
        );
        expect(zonedInstant('2026-09-15', '09:00', 'UTC')).toBe('2026-09-15T09:00:00.000Z');
        expect(zonedInstant('2026-09-15', '09:00', 'Asia/Kolkata')).toBe(
            '2026-09-15T03:30:00.000Z'
        );
    });

    it('resolves daylight-saving gaps and repeats exactly like the server (PHP)', () => {
        expect(zonedInstant('2026-09-06', '00:00', 'America/Santiago')).toBe(
            '2026-09-06T04:00:00.000Z'
        );
        expect(zonedInstant('2026-09-07', '00:00', 'America/Santiago')).toBe(
            '2026-09-07T03:00:00.000Z'
        );
        expect(zonedInstant('2026-04-05', '00:00', 'America/Santiago')).toBe(
            '2026-04-05T04:00:00.000Z'
        );
        expect(zonedInstant('2026-03-08', '02:30', 'America/New_York')).toBe(
            '2026-03-08T07:30:00.000Z'
        );
        expect(zonedInstant('2026-11-01', '01:30', 'America/New_York')).toBe(
            '2026-11-01T05:30:00.000Z'
        );
        expect(zonedInstant('2026-10-04', '02:15', 'Australia/Lord_Howe')).toBe(
            '2026-10-03T15:45:00.000Z'
        );
        expect(zonedInstant('2026-03-08', '00:00', 'America/Havana')).toBe(
            '2026-03-08T05:00:00.000Z'
        );
    });

    it('builds the same day window as the server on a day that starts with a DST jump', () => {
        expect(zonedDayWindow('2026-09-06', 'America/Santiago')).toEqual({
            from: '2026-09-06T04:00:00.000Z',
            to: '2026-09-07T04:00:00.000Z'
        });
    });

    it('handles daylight saving on both sides of the change', () => {
        expect(zonedInstant('2026-03-07', '12:00', 'America/New_York')).toBe(
            '2026-03-07T17:00:00.000Z'
        );
        expect(zonedInstant('2026-03-09', '12:00', 'America/New_York')).toBe(
            '2026-03-09T16:00:00.000Z'
        );
    });

    it('reads the day and clock of an instant in a zone', () => {
        expect(zonedDate(new Date('2026-09-16T01:00:00.000Z'), 'America/Sao_Paulo')).toBe(
            '2026-09-15'
        );
        expect(zonedDate(new Date('2026-09-16T01:00:00.000Z'), 'UTC')).toBe('2026-09-16');
        expect(zonedClock('2026-09-16T01:00:00.000Z', 'America/Sao_Paulo')).toBe('22:00');
    });

    it('builds the day window the server uses', () => {
        expect(zonedDayWindow('2026-09-15', 'America/Sao_Paulo')).toEqual({
            from: '2026-09-15T03:00:00.000Z',
            to: '2026-09-16T03:00:00.000Z'
        });
        expect(zonedDayWindow('2026-12-31', 'UTC')).toEqual({
            from: '2026-12-31T00:00:00.000Z',
            to: '2027-01-01T00:00:00.000Z'
        });
    });

    it('recognises unknown zones', () => {
        expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
        expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    });

    it('knows real calendar dates', () => {
        expect(isCalendarDate('2026-11-09')).toBe(true);
        expect(isCalendarDate('2028-02-29')).toBe(true);
        expect(isCalendarDate('2026-02-29')).toBe(false);
        expect(isCalendarDate('2026-13-01')).toBe(false);
        expect(isCalendarDate('09/11/2026')).toBe(false);
    });
});
