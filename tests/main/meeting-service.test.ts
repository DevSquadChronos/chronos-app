import { describe, expect, it } from 'vitest';
import { MEETING_APP } from '@/contracts/activity';
import type { MeetingApp } from '@/contracts/activity';
import {
    classifyMeetingMinute,
    createMeetingTally,
    parseMeetingApps,
    recordMeetingPoll
} from '@/main/services/meeting';

function tallyOf(polls: readonly (readonly MeetingApp[])[]) {
    const tally = createMeetingTally();

    for (const apps of polls) {
        recordMeetingPoll(tally, apps);
    }

    return tally;
}

function repeat<T>(value: T, times: number): T[] {
    return Array.from({ length: times }, () => value);
}

describe('meeting minute classification', () => {
    it('flags nothing when no poll saw a call', () => {
        expect(classifyMeetingMinute(tallyOf(repeat([], 60)))).toBeNull();
    });

    it('flags nothing before the first poll', () => {
        expect(classifyMeetingMinute(createMeetingTally())).toBeNull();
    });

    it('flags the minute when the call was seen in at least half of the polls', () => {
        const polls = [...repeat([MEETING_APP.ZOOM], 30), ...repeat([], 30)];

        expect(classifyMeetingMinute(tallyOf(polls))).toBe(MEETING_APP.ZOOM);
    });

    it('does not flag a minute where the call was seen in fewer than half of the polls', () => {
        const polls = [...repeat([MEETING_APP.ZOOM], 29), ...repeat([], 31)];

        expect(classifyMeetingMinute(tallyOf(polls))).toBeNull();
    });

    it('holds one value when two apps overlap, the one seen in more polls', () => {
        const polls = [
            ...repeat([MEETING_APP.SLACK_HUDDLE], 15),
            ...repeat([MEETING_APP.SLACK_HUDDLE, MEETING_APP.ZOOM], 25),
            ...repeat([MEETING_APP.ZOOM], 20)
        ];

        expect(classifyMeetingMinute(tallyOf(polls))).toBe(MEETING_APP.ZOOM);
    });

    it('breaks a tie between overlapping apps by the fixed priority', () => {
        const polls = repeat([MEETING_APP.GOOGLE_MEET, MEETING_APP.MICROSOFT_TEAMS], 60);

        expect(classifyMeetingMinute(tallyOf(polls))).toBe(MEETING_APP.MICROSOFT_TEAMS);
    });
});

describe('meeting apps from a sidecar line', () => {
    it('keeps the known apps and drops anything else', () => {
        expect(
            parseMeetingApps(['zoom', 'Weekly sync', 'discord', 'google_meet', 7, null])
        ).toEqual([MEETING_APP.ZOOM, MEETING_APP.DISCORD, MEETING_APP.GOOGLE_MEET]);
    });

    it.each([undefined, null, 'zoom', 5, {}])('reads %s as no meeting', (value) => {
        expect(parseMeetingApps(value)).toEqual([]);
    });
});
