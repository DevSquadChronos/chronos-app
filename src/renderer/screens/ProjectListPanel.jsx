import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LOAD_STATUS } from '@/lib/status';
import { TASKS_ERROR_CODE } from '../../contracts/organizations';
import { Input } from '@/components/ui/input.jsx';
import { Button } from '@/components/ui/button.jsx';

function PanelMessage({ children }) {
    return <p className="px-6 py-4 text-sm text-muted-foreground">{children}</p>;
}

function ProjectItem({ project, selected, onSelect }) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(project.id)}
            className={cn(
                'flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent',
                selected && 'bg-accent'
            )}
        >
            <span className="truncate">{project.name}</span>
            <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
                {project.tasks.length}
            </span>
        </button>
    );
}

export default function ProjectListPanel({
    status,
    errorCode = null,
    projects,
    search,
    onSearchChange,
    selectedProjectId,
    onSelectProject,
    onRetry
}) {
    const noMatch = status === LOAD_STATUS.READY && projects.length === 0;

    return (
        <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-border xl:w-72">
            {status !== LOAD_STATUS.EMPTY && (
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

            {status === LOAD_STATUS.LOADING && <PanelMessage>Loading projects…</PanelMessage>}

            {status === LOAD_STATUS.EMPTY && (
                <PanelMessage>
                    You are not on any project with tasks yet. Contact your Product Manager or Owner
                    to get access.
                </PanelMessage>
            )}

            {status === LOAD_STATUS.ERROR && errorCode === TASKS_ERROR_CODE.FORBIDDEN && (
                <PanelMessage>You no longer have access to this organization.</PanelMessage>
            )}

            {status === LOAD_STATUS.ERROR && errorCode !== TASKS_ERROR_CODE.FORBIDDEN && (
                <div className="flex flex-col items-start gap-2 px-6 py-4">
                    <p className="text-sm text-muted-foreground">
                        We couldn&apos;t load your projects.
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}

            {noMatch && (
                <div className="flex flex-col items-start gap-2 px-6 py-4">
                    <p className="text-sm text-muted-foreground">
                        No project matches “{search.trim()}”.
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

            {status === LOAD_STATUS.READY && projects.length > 0 && (
                <div className="mt-1 flex flex-col gap-1 px-3 pb-3">
                    <h2 className="px-3 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Projects
                    </h2>

                    {projects.map((project) => (
                        <ProjectItem
                            key={project.id}
                            project={project}
                            selected={project.id === selectedProjectId}
                            onSelect={onSelectProject}
                        />
                    ))}
                </div>
            )}
        </aside>
    );
}
