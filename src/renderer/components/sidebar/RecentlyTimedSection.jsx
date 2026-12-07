import { useTranslation } from 'react-i18next';
import { formatRelativeDay, localDayKey } from '@/helpers/relative-day';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useDayKey from '@/renderer/hooks/use-day-key';
import { TrustedDate } from '@/renderer/lib/trusted-clock';
import { formatTaskTime } from '@/renderer/lib/utils';
import RecentTaskRow from './RecentTaskRow';
import SectionHeading from './SectionHeading';

export default function RecentlyTimedSection() {
    const { t } = useTranslation();
    const { taskList, taskSelection, todayPlan } = useTimerWorkspace();
    const { selectedItem, trackedTaskId, runningTaskId, selectRecentlyTimedTask } = taskSelection;
    const { recentlyTimed: recent, searchTerm, dailyMs } = taskList;
    const selectedTaskId = selectedItem?.section === 'recently-timed' ? selectedItem.taskId : null;

    const today = useDayKey();

    if (searchTerm || recent.length === 0) {
        return null;
    }

    function timeLabelFor(task) {
        const running = task.id === runningTaskId;

        if (!running && localDayKey(task.lastTrackedAt) !== today) {
            return '';
        }

        return formatTaskTime(dailyMs[task.id] ?? 0, running);
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading title={t('Recently timed')} rule />

            {recent.map((task) => (
                <RecentTaskRow
                    key={task.id}
                    task={task}
                    selected={task.id === selectedTaskId}
                    tracked={task.id === trackedTaskId}
                    timeLabel={timeLabelFor(task)}
                    relativeDay={formatRelativeDay(task.lastTrackedAt, t, new TrustedDate())}
                    rowId={`recent:${task.id}`}
                    pinned={todayPlan.isPinned(task.id)}
                    draggable={todayPlan.drag.enabled}
                    dragging={todayPlan.drag.draggingTaskId === task.id}
                    onSelect={selectRecentlyTimedTask}
                    onTogglePin={todayPlan.togglePin}
                    onDragStart={todayPlan.drag.startTask}
                    onDragEnd={todayPlan.drag.end}
                />
            ))}
        </div>
    );
}
