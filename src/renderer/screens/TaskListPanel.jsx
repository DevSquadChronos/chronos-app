import { useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input.jsx';
import { Button } from '@/components/ui/button.jsx';

function matchesSearch(task, term) {
    if (!term) return true;

    const needle = term.toLowerCase();

    return (
        task.title.toLowerCase().includes(needle) ||
        task.project.name.toLowerCase().includes(needle)
    );
}

function groupByProject(tasks) {
    const groups = [];
    const byProjectId = new Map();

    for (const task of tasks) {
        let group = byProjectId.get(task.project.id);

        if (!group) {
            group = { id: task.project.id, name: task.project.name, tasks: [] };
            byProjectId.set(group.id, group);
            groups.push(group);
        }

        group.tasks.push(task);
    }

    return groups;
}

function TaskItem({ task, selected, onSelect }) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(task.id)}
            className={cn(
                'w-full truncate rounded-md px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent',
                selected && 'bg-accent'
            )}
        >
            {task.title}
        </button>
    );
}

function ProjectGroup({ project, selectedTaskId, onSelectTask }) {
    const [open, setOpen] = useState(true);

    return (
        <Collapsible open={open} onOpenChange={setOpen} className="mt-4 px-3">
            <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {project.name}
                {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </CollapsibleTrigger>

            <CollapsibleContent className="mt-1 flex flex-col gap-1">
                {project.tasks.map((task) => (
                    <TaskItem
                        key={task.id}
                        task={task}
                        selected={task.id === selectedTaskId}
                        onSelect={onSelectTask}
                    />
                ))}
            </CollapsibleContent>
        </Collapsible>
    );
}

function PanelMessage({ children }) {
    return <p className="px-6 py-4 text-sm text-muted-foreground">{children}</p>;
}

export default function TaskListPanel({
    status,
    errorCode = null,
    tasks,
    search,
    onSearchChange,
    selectedTaskId,
    onSelectTask,
    onRetry
}) {
    const matching = tasks.filter((task) => matchesSearch(task, search.trim()));
    const groups = groupByProject(matching);
    const noMatch = status === 'ready' && groups.length === 0;

    return (
        <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-border xl:w-72">
            {status !== 'empty' && (
                <div className="relative p-3">
                    <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="text"
                        placeholder="Search projects & tasks"
                        value={search}
                        onChange={(event) => onSearchChange(event.target.value)}
                        className="py-2 pr-3 pl-9"
                    />
                </div>
            )}

            {status === 'loading' && <PanelMessage>Loading tasks…</PanelMessage>}

            {status === 'empty' && (
                <PanelMessage>
                    You have no assigned tasks. Contact your Product Manager or Owner to get work
                    assigned.
                </PanelMessage>
            )}

            {status === 'error' && errorCode === 'forbidden' && (
                <PanelMessage>You no longer have access to this organization.</PanelMessage>
            )}

            {status === 'error' && errorCode !== 'forbidden' && (
                <div className="flex flex-col items-start gap-2 px-6 py-4">
                    <p className="text-sm text-muted-foreground">
                        We couldn&apos;t load your tasks.
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}

            {noMatch && (
                <div className="flex flex-col items-start gap-2 px-6 py-4">
                    <p className="text-sm text-muted-foreground">
                        No assigned task matches “{search.trim()}”.
                    </p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onSearchChange('')}
                    >
                        Clear search
                    </Button>
                </div>
            )}

            {status === 'ready' &&
                groups.map((project) => (
                    <ProjectGroup
                        key={project.id}
                        project={project}
                        selectedTaskId={selectedTaskId}
                        onSelectTask={onSelectTask}
                    />
                ))}
        </aside>
    );
}
