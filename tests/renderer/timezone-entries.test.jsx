import { describe, expect, it } from 'vitest';
import {
    buildTimezoneEntries,
    SYSTEM_DEFAULT_ID,
    timezoneErrorMessage
} from '@/renderer/lib/timezone-entries';

const ZONES = ['America/New_York', 'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Tokyo', 'UTC'];

const following = { custom: null };
const custom = { custom: 'Asia/Tokyo' };

const WINTER = new Date('2026-01-15T12:00:00Z');
const SUMMER = new Date('2026-07-15T12:00:00Z');

function build(state, systemZone = 'America/Sao_Paulo', zones = ZONES, now = WINTER) {
    return buildTimezoneEntries({ state, systemZone, zones, now });
}

const selected = (entries) => entries.filter((entry) => entry.selected).map((entry) => entry.id);

describe('buildTimezoneEntries (DTT-292)', () => {
    it('lists the system default first, labelled with the device timezone', () => {
        const [first] = build(following);

        expect(first).toMatchObject({
            id: SYSTEM_DEFAULT_ID,
            value: null,
            label: '(UTC -03:00) Sao Paulo, America',
            isSystemDefault: true,
            isYours: true
        });
    });

    it('selects the system default when the member has no personal timezone', () => {
        expect(selected(build(following))).toEqual([SYSTEM_DEFAULT_ID]);
    });

    it('selects the personal timezone and still lists the system default', () => {
        const entries = build(custom);

        expect(selected(entries)).toEqual(['Asia/Tokyo']);
        expect(entries[0].id).toBe(SYSTEM_DEFAULT_ID);
    });

    it('lists the device timezone once, as the system default', () => {
        const entries = build(following);

        expect(entries.filter((entry) => entry.id === 'America/Sao_Paulo')).toHaveLength(0);
        expect(entries.filter((entry) => entry.isYours)).toHaveLength(1);
    });

    it('selects the system default when the personal timezone equals the device one', () => {
        expect(selected(build({ custom: 'America/Sao_Paulo' }))).toEqual([SYSTEM_DEFAULT_ID]);
    });

    it('lists every other supported timezone once, ordered by UTC offset', () => {
        const ids = build(following).map((entry) => entry.id);

        expect(ids).toEqual([
            SYSTEM_DEFAULT_ID,
            'America/New_York',
            'UTC',
            'Asia/Kolkata',
            'Asia/Tokyo'
        ]);
    });

    it('labels each entry with its UTC offset, city and region', () => {
        const labels = Object.fromEntries(build(following).map((entry) => [entry.id, entry.label]));

        expect(labels).toMatchObject({
            'America/New_York': '(UTC -05:00) New York, America',
            UTC: '(UTC +00:00) UTC',
            'Asia/Kolkata': '(UTC +05:30) Kolkata, Asia',
            'Asia/Tokyo': '(UTC +09:00) Tokyo, Asia'
        });
    });

    it('follows daylight saving time in the offset', () => {
        expect(build(following, 'America/New_York', ZONES, SUMMER)[0].label).toBe(
            '(UTC -04:00) New York, America'
        );
    });

    it('keeps the plain timezone name as a label when the offset cannot be read', () => {
        const entry = build({ custom: 'Etc/Unknown' }, undefined, ['Asia/Tokyo']).find(
            (item) => item.id === 'Etc/Unknown'
        );

        expect(entry.label).toBe('Etc/Unknown');
    });

    it('offers the device timezone even when the platform list lacks it (legacy alias)', () => {
        const entries = build(following, 'Asia/Calcutta');

        expect(entries[0]).toMatchObject({
            id: SYSTEM_DEFAULT_ID,
            label: '(UTC +05:30) Calcutta, Asia'
        });
    });

    it('keeps exactly one entry selected for a personal timezone missing from the list', () => {
        const entries = build({ custom: 'Etc/Unknown' }, undefined, ['Asia/Tokyo']);

        expect(selected(entries)).toEqual(['Etc/Unknown']);
    });

    it.each([
        ['following', following, 'America/Sao_Paulo'],
        ['custom', custom, 'America/Sao_Paulo'],
        ['custom is device', { custom: 'America/Sao_Paulo' }, 'America/Sao_Paulo']
    ])('marks exactly one entry selected (%s)', (_label, state, systemZone) => {
        expect(selected(build(state, systemZone))).toHaveLength(1);
    });
});

describe('timezoneErrorMessage', () => {
    it.each([
        ['invalid_timezone', /not accepted/i],
        ['forbidden', /member/i],
        ['not_found', /organization/i],
        ['rate_limited', /too many/i],
        ['network_error', /connection|offline/i],
        ['session_expired', /sign in/i],
        ['unknown_error', /try again/i]
    ])('gives %s its own clear message', (code, pattern) => {
        expect(timezoneErrorMessage(code)).toMatch(pattern);
    });

    it('never leaves the member without a message', () => {
        expect(timezoneErrorMessage('something_new')).toMatch(/try again/i);
    });

    it('gives each known failure a distinct message', () => {
        const codes = [
            'invalid_timezone',
            'forbidden',
            'not_found',
            'rate_limited',
            'network_error',
            'session_expired'
        ];

        expect(new Set(codes.map(timezoneErrorMessage)).size).toBe(codes.length);
    });
});
