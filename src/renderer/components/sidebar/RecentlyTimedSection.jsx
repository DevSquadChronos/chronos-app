import { formatDurationShort } from '@/renderer/lib/utils';
import { formatRunningShort } from '@/helpers/duration';
import { formatRelativeDay, localDayKey } from '@/helpers/relative-day';
import { TrustedDate } from '@/renderer/lib/trusted-clock';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useRecentDayTotals from '@/renderer/hooks/use-recent-day-totals';
import RecentTaskRow from './RecentTaskRow';
import SectionHeading from './SectionHeading';

const MIN_SHOWN_MS = 60_000;

function shortOrDash(ms) {
    return ms >= MIN_SHOWN_MS ? formatDurationShort(ms) : '—';
}

export default function RecentlyTimedSection() {
    const { activeOrganizationSlug } = useOrganizations();
    const { tracking, taskList, taskSelection, todayPlan } = useTimerWorkspace();
    const { selectedItem, trackedTaskId, selectRecentlyTimedTask } = taskSelection;
    const { recentlyTimed: recent, searchTerm, dailyMs } = taskList;
    const selectedTaskId = selectedItem?.section === 'recently-timed' ? selectedItem.taskId : null;

    const today = localDayKey(new TrustedDate());
    const pastKeys = recent
        .map((task) => `${task.id}@${localDayKey(task.lastTrackedAt)}`)
        .filter((key) => !key.endsWith(`@${today}`))
        .sort()
        .join(',');

    const totals = useRecentDayTotals(activeOrganizationSlug, pastKeys, tracking.summaryToken);

    if (searchTerm || recent.length === 0) return null;

    function timeLabelFor(task) {
        const daily = dailyMs[task.id] ?? 0;

        if (task.id === trackedTaskId) return formatRunningShort(daily);

        const day = localDayKey(task.lastTrackedAt);

        if (day === today) return shortOrDash(daily);

        return shortOrDash((totals.get(`${task.id}@${day}`) ?? 0) * 1000);
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading title="Recently timed" rule />

            {recent.map((task) => (
                <RecentTaskRow
                    key={task.id}
                    task={task}
                    selected={task.id === selectedTaskId}
                    tracked={task.id === trackedTaskId}
                    timeLabel={timeLabelFor(task)}
                    relativeDay={formatRelativeDay(task.lastTrackedAt, new TrustedDate())}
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
