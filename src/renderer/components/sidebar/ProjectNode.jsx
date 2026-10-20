import { ChevronDown, ChevronUp } from 'lucide-react';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger
} from '@/renderer/components/ui/collapsible';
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
    const Chevron = isExpanded ? ChevronUp : ChevronDown;

    return (
        <Collapsible
            open={isExpanded}
            onOpenChange={() => onToggleExpand(project.id)}
            className="pt-1 border-t border-border first:border-t-0 first:pt-0"
        >
            <CollapsibleTrigger asChild>
                <button
                    type="button"
                    className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors"
                >
                    <span className="truncate text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-300">
                        {project.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs font-normal text-muted-foreground tabular-nums">
                        {project.tasks.length}
                        <Chevron className="size-4" />
                    </span>
                </button>
            </CollapsibleTrigger>

            <CollapsibleContent className="flex flex-col gap-1 pt-1">
                {project.tasks.length === 0 ? (
                    <p className="px-6 py-2 text-sm text-muted-foreground">No tasks yet.</p>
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
