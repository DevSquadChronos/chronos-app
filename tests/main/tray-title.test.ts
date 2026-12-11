import { describe, expect, it, vi } from 'vitest';
import type { TrackingSnapshot } from '@/contracts/tracking';
import {
    ANSI_RESET,
    COUNTDOWN_COLOR,
    LOGO_GAP,
    PAUSED_SYMBOL,
    buildTitle,
    formatTimeboxCountdown,
    withLogoGap
} from '@/main/native/tray/title';

vi.mock('electron', () => ({}));
vi.mock('@/main/services/tracking/daily-elapsed', () => ({
    totalElapsedMs: (snapshot: TrackingSnapshot) => snapshot.durationMs
}));

function snapshot(overrides: Partial<TrackingSnapshot> = {}): TrackingSnapshot {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas',
        task: { id: 42, title: 'Fix login', projectName: 'Website' },
        status: 'running',
        startedAt: '2026-11-10T10:00:00.000Z',
        durationMs: 75 * 60_000,
        runningSince: null,
        syncState: 'synced',
        dailyBaselineMs: 0,
        ...overrides
    };
}

describe('tray title gap', () => {
    it('puts a gap between the logo and the task name', () => {
        expect(withLogoGap('Offline sync · 00:05')).toBe(`${LOGO_GAP}Offline sync · 00:05`);
    });

    it('keeps an empty title empty so the idle logo stays centered', () => {
        expect(withLogoGap('')).toBe('');
    });

    it('is a single whitespace character that is not a regular space', () => {
        expect(LOGO_GAP).toHaveLength(1);
        expect(LOGO_GAP.trim()).toBe('');
        expect(LOGO_GAP).not.toBe(' ');
    });
});

describe('timebox countdown text (DTT-260)', () => {
    it('shows the time left in the timer format', () => {
        expect(formatTimeboxCountdown({ remainingSeconds: 2_700, onLimit: 'notify' })).toBe(
            '45:00'
        );
        expect(formatTimeboxCountdown({ remainingSeconds: 4_500, onLimit: 'notify' })).toBe(
            '1:15:00'
        );
    });
});

describe('timebox countdown at the limit (DTT-260)', () => {
    it('counts overtime with a plus sign when the timebox only notifies', () => {
        expect(formatTimeboxCountdown({ remainingSeconds: -300, onLimit: 'notify' })).toBe(
            '+05:00'
        );
        expect(formatTimeboxCountdown({ remainingSeconds: 0, onLimit: 'notify' })).toBe('+00:00');
        expect(formatTimeboxCountdown({ remainingSeconds: -3_900, onLimit: 'notify' })).toBe(
            '+1:05:00'
        );
    });

    it('stops at zero when the timebox pauses the timer', () => {
        expect(
            formatTimeboxCountdown({ remainingSeconds: -300, onLimit: 'notify_and_pause' })
        ).toBe('00:00');
        expect(formatTimeboxCountdown({ remainingSeconds: 0, onLimit: 'notify_and_pause' })).toBe(
            '00:00'
        );
    });

    it('shows the paused timer beside a zero countdown at the limit', () => {
        expect(
            buildTitle(snapshot({ status: 'paused', durationMs: 120 * 60_000 }), {
                remainingSeconds: 0,
                onLimit: 'notify_and_pause'
            })
        ).toBe(
            `Fix login · 2:00:00 ${COUNTDOWN_COLOR}00:00${ANSI_RESET}${LOGO_GAP}${PAUSED_SYMBOL}`
        );
    });
});

describe('tray title with a timebox countdown (DTT-260)', () => {
    const countdown = { remainingSeconds: 2_700, onLimit: 'notify' } as const;

    it('puts the gray countdown right after the timer', () => {
        expect(buildTitle(snapshot(), countdown)).toBe(
            `Fix login · 1:15:00 ${COUNTDOWN_COLOR}45:00${ANSI_RESET}`
        );
    });

    it('resets the color before the paused symbol', () => {
        expect(buildTitle(snapshot({ status: 'paused' }), countdown)).toBe(
            `Fix login · 1:15:00 ${COUNTDOWN_COLOR}45:00${ANSI_RESET}${LOGO_GAP}${PAUSED_SYMBOL}`
        );
    });

    it('keeps the title unchanged without a countdown', () => {
        expect(buildTitle(snapshot(), null)).toBe('Fix login · 1:15:00');
        expect(buildTitle(snapshot())).toBe('Fix login · 1:15:00');
        expect(buildTitle(snapshot({ status: 'paused' }), null)).toBe(
            `Fix login · 1:15:00${LOGO_GAP}${PAUSED_SYMBOL}`
        );
    });

    it('stays empty with no tracking session', () => {
        expect(buildTitle(null, countdown)).toBe('');
    });

    it('strips control characters from the task title', () => {
        const title = 'Fix\u001b[31m login\n';

        expect(buildTitle(snapshot({ task: { id: 42, title, projectName: 'Website' } }))).toBe(
            'Fix[31m login · 1:15:00'
        );
    });
});
