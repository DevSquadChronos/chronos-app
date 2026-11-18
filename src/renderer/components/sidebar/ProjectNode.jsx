import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger
} from '@/renderer/components/ui/collapsible';
import { cn } from '@/renderer/lib/utils';
import TaskNode from './TaskNode';

export default function ProjectNode({
    project,
    isExpanded,
    onToggleExpand,
    selectedTaskId,
    trackedTaskId,
    runningTaskId,
    dailyMs,
    isPinned,
    drag,
    onSelectTask,
    onTogglePin
}) {
    const { t } = useTranslation();

    return (
        <Collapsible open={isExpanded} onOpenChange={() => onToggleExpand(project.id)}>
            <CollapsibleTrigger asChild>
                <button
                    type="button"
                    className="group flex h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-[13px] font-semibold transition-colors outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-brand-electric/60"
                >
                    <span className="truncate text-sidenav-text group-hover:text-white">
                        {project.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-sidenav-text-faint tabular-nums">
                        {project.tasks.length}
                        <ChevronDown
                            aria-hidden="true"
                            className={cn(
                                'size-4 transition-transform duration-300 motion-reduce:transition-none',
                                isExpanded && 'rotate-180'
                            )}
                        />
                    </span>
                </button>
            </CollapsibleTrigger>

            <CollapsibleContent className="flex flex-col gap-0.5 pb-1">
                {project.tasks.length === 0 ? (
                    <p className="px-6 py-2 text-sm text-sidenav-text-faint">
                        {t('sidebar.project.noTasks')}
                    </p>
                ) : (
                    project.tasks.map((task) => (
                        <TaskNode
                            key={task.id}
                            task={task}
                            selected={task.id === selectedTaskId}
                            tracked={task.id === trackedTaskId}
                            running={task.id === runningTaskId}
                            dailyMs={dailyMs[task.id] ?? 0}
                            rowId={`projects:${task.id}`}
                            pinned={isPinned?.(task.id) ?? false}
                            draggable={drag?.enabled ?? false}
                            dragging={drag?.draggingTaskId === task.id}
                            onSelect={onSelectTask}
                            onTogglePin={onTogglePin}
                            onDragStart={drag?.startTask}
                            onDragEnd={drag?.end}
                        />
                    ))
                )}
            </CollapsibleContent>
        </Collapsible>
    );
}
