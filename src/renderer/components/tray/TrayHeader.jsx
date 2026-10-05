import { TRAY_STATUS } from '@/contracts/tray';
import { Button } from '@/renderer/components/ui/button';
import useTrayElapsed from '@/renderer/hooks/use-tray-elapsed';
import { cn, formatElapsed } from '@/renderer/lib/utils';
import dotBlue from '@/renderer/assets/tray/dot-blue.svg';
import dotGreen from '@/renderer/assets/tray/dot-green.svg';
import pauseIcon from '@/renderer/assets/tray/pause.svg';
import playIcon from '@/renderer/assets/tray/play.svg';

const BADGES = {
    [TRAY_STATUS.RUNNING]: {
        label: 'Tracking',
        dot: dotGreen,
        className: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300'
    },
    [TRAY_STATUS.PAUSED]: {
        label: 'Selected',
        dot: dotBlue,
        className: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
    }
};

function StatusBadge({ status }) {
    const badge = BADGES[status];

    return (
        <div
            className={cn(
                'flex items-center rounded-[6px] border border-slate-900/5 py-px pr-1 pl-1.5 dark:border-white/10',
                badge.className
            )}
        >
            <span className="relative flex size-3 items-center justify-center rounded-[4px] p-0.5">
                <span className="relative size-2">
                    <img src={badge.dot} alt="" className="absolute -inset-0.5 max-w-none" />
                </span>
            </span>
            <span className="px-1 text-xs leading-5 font-medium whitespace-nowrap">
                {badge.label}
            </span>
        </div>
    );
}

export default function TrayHeader({ status, session, onPauseResume }) {
    const elapsedMs = useTrayElapsed(session, status);
    const running = status === TRAY_STATUS.RUNNING;

    return (
        <div className="flex flex-col gap-3 border-b border-graphite-100 bg-graphite-50 p-3 dark:border-border dark:bg-slate-800">
            <div className="flex">
                <StatusBadge status={status} />
            </div>
            <div className="flex h-8 items-center justify-between gap-2">
                <p
                    role="timer"
                    className="text-xl leading-8 font-bold text-foreground tabular-nums"
                >
                    {formatElapsed(elapsedMs)}
                </p>
                <Button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    size="icon-sm"
                    aria-label={running ? 'Pause tracking' : 'Resume tracking'}
                    className={running ? 'bg-warning-solid' : 'bg-mint-600'}
                    onClick={onPauseResume}
                >
                    <img src={running ? pauseIcon : playIcon} alt="" />
                </Button>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
                <p className="truncate text-sm leading-5 font-semibold text-slate-700 dark:text-slate-200">
                    {session.taskTitle}
                </p>
                <p className="truncate text-xs leading-4 text-muted-foreground">
                    {session.projectName}
                </p>
            </div>
        </div>
    );
}
