import type { TrackingSnapshot } from '@/contracts/tracking';
import { formatElapsedCompact } from '@/helpers/duration';
import { totalElapsedMs } from '@/main/services/tracking/daily-elapsed';

export const MAX_TITLE_BAR_TASK_TITLE_LENGTH = 20;
export const MAX_MENU_ITEM_TASK_TITLE_LENGTH = 36;
export const LOGO_GAP = '\u2002';
export const PAUSED_SYMBOL = '\u23F8\uFE0E';

export function truncateTaskTitle(title: string, maxLength: number): string {
    return title.length > maxLength ? `${title.slice(0, maxLength - 1)}…` : title;
}

export function buildTitle(snapshot: TrackingSnapshot | null): string {
    if (!snapshot) {
        return '';
    }

    const taskTitle = truncateTaskTitle(snapshot.task.title, MAX_TITLE_BAR_TASK_TITLE_LENGTH);
    const elapsed = formatElapsedCompact(totalElapsedMs(snapshot));

    return snapshot.status === 'paused'
        ? `${taskTitle} · ${elapsed}${LOGO_GAP}${PAUSED_SYMBOL}`
        : `${taskTitle} · ${elapsed}`;
}

export function withLogoGap(title: string): string {
    return title ? `${LOGO_GAP}${title}` : title;
}
