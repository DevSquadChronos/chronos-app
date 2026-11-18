import { TIMEBOX_ON_LIMIT } from '@/contracts/timebox';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { formatElapsedCompact } from '@/helpers/duration';
import { totalElapsedMs } from '@/main/services/tracking/daily-elapsed';
import type { TimeboxCountdown } from '@/main/types/timebox';

export const MAX_TITLE_BAR_TASK_TITLE_LENGTH = 20;
export const MAX_MENU_ITEM_TASK_TITLE_LENGTH = 36;
export const LOGO_GAP = '\u2002';
export const PAUSED_SYMBOL = '\u23F8\uFE0E';
export const COUNTDOWN_COLOR = '\u001b[1;30m';
export const ANSI_RESET = '\u001b[0m';

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/g;

export function truncateTaskTitle(title: string, maxLength: number): string {
    return title.length > maxLength ? `${title.slice(0, maxLength - 1)}…` : title;
}

export function formatTimeboxCountdown({ remainingSeconds, onLimit }: TimeboxCountdown): string {
    if (remainingSeconds > 0) {
        return formatElapsedCompact(remainingSeconds * 1000);
    }

    return onLimit === TIMEBOX_ON_LIMIT.NOTIFY
        ? `+${formatElapsedCompact(-remainingSeconds * 1000)}`
        : formatElapsedCompact(0);
}

export function buildTitle(
    snapshot: TrackingSnapshot | null,
    countdown: TimeboxCountdown | null = null
): string {
    if (!snapshot) {
        return '';
    }

    const taskTitle = truncateTaskTitle(
        snapshot.task.title.replace(CONTROL_CHARACTERS, ''),
        MAX_TITLE_BAR_TASK_TITLE_LENGTH
    );
    const elapsed = formatElapsedCompact(totalElapsedMs(snapshot));
    const timebox = countdown
        ? ` ${COUNTDOWN_COLOR}${formatTimeboxCountdown(countdown)}${ANSI_RESET}`
        : '';
    const title = `${taskTitle} · ${elapsed}${timebox}`;

    return snapshot.status === 'paused' ? `${title}${LOGO_GAP}${PAUSED_SYMBOL}` : title;
}

export function withLogoGap(title: string): string {
    return title ? `${LOGO_GAP}${title}` : title;
}
