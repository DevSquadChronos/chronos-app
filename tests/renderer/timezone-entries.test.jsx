import { describe, expect, it } from 'vitest';
import {
    buildTimezoneEntries,
    ORGANIZATION_DEFAULT_ID,
    timezoneErrorMessage
} from '@/renderer/lib/timezone-entries';

const ZONES = ['America/New_York', 'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Tokyo', 'UTC'];

const following = {
    custom: null,
    organization: 'America/New_York',
    effective: 'America/New_York'
};
const custom = {
    custom: 'Asia/Tokyo',
    organization: 'America/New_York',
    effective: 'Asia/Tokyo'
};

const WINTER = new Date('2026-01-15T12:00:00Z');
const SUMMER = new Date('2026-07-15T12:00:00Z');

function build(state, systemZone = 'America/Sao_Paulo', zones = ZONES, now = WINTER) {
    return buildTimezoneEntries({ state, systemZone, zones, now });
}

const selected = (entries) => entries.filter((entry) => entry.selected).map((entry) => entry.id);

describe('buildTimezoneEntries (DTT-292)', () => {
    it('lists the organization default first, labelled with its timezone', () => {
        const [first] = build(following);

        expect(first).toMatchObject({
            id: ORGANIZATION_DEFAULT_ID,
            value: null,
            label: '(UTC -05:00) New York, America',
            isOrganizationDefault: true,
            isYours: false
        });
    });

    it('selects the organization default when the member has no personal timezone', () => {
        expect(selected(build(following))).toEqual([ORGANIZATION_DEFAULT_ID]);
    });

    it('selects the personal timezone and still lists the organization default', () => {
        const entries = build(custom);

        expect(selected(entries)).toEqual(['Asia/Tokyo']);
        expect(entries[0].id).toBe(ORGANIZATION_DEFAULT_ID);
    });

    it('flags the device timezone as Yours', () => {
        const entries = build(following);

        expect(entries.find((entry) => entry.id === 'America/Sao_Paulo')).toMatchObject({
            id: 'America/Sao_Paulo',
            value: 'America/Sao_Paulo',
            isYours: true,
            isOrganizationDefault: false
        });
    });

    it('selects the device entry when it is the personal timezone', () => {
        expect(
            selected(
                build({ ...custom, custom: 'America/Sao_Paulo', effective: 'America/Sao_Paulo' })
            )
        ).toEqual(['America/Sao_Paulo']);
    });

    it('merges the labels into one entry when the device timezone is the organization default', () => {
        const entries = build(following, 'America/New_York');

        expect(entries.filter((entry) => entry.id === 'America/New_York')).toHaveLength(0);
        expect(entries[0]).toMatchObject({
            id: ORGANIZATION_DEFAULT_ID,
            value: null,
            isOrganizationDefault: true,
            isYours: true
        });
        expect(entries.filter((entry) => entry.isYours)).toHaveLength(1);
    });

    it('lists every other supported timezone once, ordered by UTC offset', () => {
        const ids = build(following).map((entry) => entry.id);

        expect(ids).toEqual([
            ORGANIZATION_DEFAULT_ID,
            'America/Sao_Paulo',
            'UTC',
            'Asia/Kolkata',
            'Asia/Tokyo'
        ]);
    });

    it('labels each entry with its UTC offset, city and region', () => {
        const labels = Object.fromEntries(build(following).map((entry) => [entry.id, entry.label]));

        expect(labels).toMatchObject({
            'America/Sao_Paulo': '(UTC -03:00) Sao Paulo, America',
            UTC: '(UTC +00:00) UTC',
            'Asia/Kolkata': '(UTC +05:30) Kolkata, Asia',
            'Asia/Tokyo': '(UTC +09:00) Tokyo, Asia'
        });
    });

    it('follows daylight saving time in the offset', () => {
        expect(build(following, '', ZONES, SUMMER)[0].label).toBe('(UTC -04:00) New York, America');
    });

    it('keeps the plain timezone name as a label when the offset cannot be read', () => {
        const state = { ...custom, custom: 'Etc/Unknown', effective: 'Etc/Unknown' };
        const entry = build(state, '', ['Asia/Tokyo']).find((item) => item.id === 'Etc/Unknown');

        expect(entry.label).toBe('Etc/Unknown');
    });

    it('selects the organization default when the personal timezone equals it', () => {
        const state = { ...custom, custom: 'America/New_York', effective: 'America/New_York' };

        expect(selected(build(state))).toEqual([ORGANIZATION_DEFAULT_ID]);
    });

    it('offers the device timezone even when the platform list lacks it (legacy alias)', () => {
        const entries = build(following, 'Asia/Calcutta');

        expect(entries.find((entry) => entry.isYours)).toMatchObject({
            id: 'Asia/Calcutta',
            label: '(UTC +05:30) Calcutta, Asia'
        });
    });

    it('omits the Yours entry when the device timezone is unknown', () => {
        const entries = build(following, '');

        expect(entries.some((entry) => entry.isYours)).toBe(false);
        expect(entries).toHaveLength(ZONES.length);
    });

    it('keeps exactly one entry selected for a personal timezone missing from the list', () => {
        const state = { ...custom, custom: 'Etc/Unknown', effective: 'Etc/Unknown' };
        const entries = build(state, '', ['Asia/Tokyo']);

        expect(selected(entries)).toEqual(['Etc/Unknown']);
    });

    it.each([
        ['following', following, 'America/Sao_Paulo'],
        ['following merged', following, 'America/New_York'],
        ['custom', custom, 'America/Sao_Paulo'],
        ['custom is device', { ...custom, custom: 'America/Sao_Paulo' }, 'America/Sao_Paulo']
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
