import { MEETING_APP } from '@/contracts/activity';
import type { MeetingApp } from '@/contracts/activity';

export interface MeetingTally {
    polls: number;
    flaggedPolls: number;
    appPolls: Partial<Record<MeetingApp, number>>;
}

const APP_PRIORITY: readonly MeetingApp[] = [
    MEETING_APP.ZOOM,
    MEETING_APP.MICROSOFT_TEAMS,
    MEETING_APP.SLACK_HUDDLE,
    MEETING_APP.DISCORD,
    MEETING_APP.GOOGLE_MEET,
    MEETING_APP.OTHER
];

export function createMeetingTally(): MeetingTally {
    return { polls: 0, flaggedPolls: 0, appPolls: {} };
}

export function parseMeetingApps(value: unknown): MeetingApp[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return APP_PRIORITY.filter((app) => value.includes(app));
}

export function recordMeetingPoll(tally: MeetingTally, apps: readonly MeetingApp[]): void {
    tally.polls += 1;

    if (apps.length === 0) {
        return;
    }

    tally.flaggedPolls += 1;

    for (const app of apps) {
        tally.appPolls[app] = (tally.appPolls[app] ?? 0) + 1;
    }
}

export function classifyMeetingMinute(tally: MeetingTally): MeetingApp | null {
    if (tally.polls === 0 || tally.flaggedPolls * 2 < tally.polls) {
        return null;
    }

    let winner: MeetingApp | null = null;
    let winnerPolls = 0;

    for (const app of APP_PRIORITY) {
        const appPolls = tally.appPolls[app] ?? 0;

        if (appPolls > winnerPolls) {
            winner = app;
            winnerPolls = appPolls;
        }
    }

    return winner;
}
