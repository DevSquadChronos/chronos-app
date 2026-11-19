import { AlarmClock, Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { timeboxLeftLabel, timeboxLeftMs } from '@/helpers/timebox';
import { Button } from '@/renderer/components/ui/button';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { cn } from '@/renderer/lib/utils';

export default function TimeboxButton({ task }) {
    const { t } = useTranslation();
    const { timebox } = useTimerWorkspace();

    if (!task) {
        return null;
    }

    const box = task.timebox;
    const leftMs = box ? timeboxLeftMs(box, timebox.usedMs(task)) : null;
    const over = leftMs !== null && leftMs <= 0;
    const Icon = over ? AlarmClock : Hourglass;

    return (
        <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={box ? t('timer.timebox.editAria') : t('timer.timebox.setAria')}
            onClick={() => timebox.open(task.id)}
            className={cn(
                'absolute top-4 right-4',
                over &&
                    'text-danger-400 hover:bg-danger-400/10 hover:text-danger-500 dark:text-danger-300 dark:hover:text-danger-200'
            )}
        >
            <Icon aria-hidden="true" />
            {box ? timeboxLeftLabel(leftMs, t) : t('timer.timebox.setTimebox')}
        </Button>
    );
}
