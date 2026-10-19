import { Search, X } from 'lucide-react';
import { Input } from '@/renderer/components/ui/input.jsx';
import { LOAD_STATUS } from '@/renderer/lib/status';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function SidebarSearch({ ref }) {
    const { taskList, newTask } = useTimerWorkspace();
    const { search: value, onSearchChange: onChange, status, noMatches, searchTerm } = taskList;

    if (status === LOAD_STATUS.EMPTY) return null;

    return (
        <div className="relative px-3 py-5">
            <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
                ref={ref}
                type="text"
                placeholder="Search projects & tasks"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter' || !noMatches) return;

                    event.preventDefault();
                    newTask.openNewTask(searchTerm, true);
                }}
                className="py-2 pr-9 pl-9"
            />
            {value && (
                <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => onChange('')}
                    className="absolute top-1/2 right-6 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                >
                    <X className="size-4" />
                </button>
            )}
        </div>
    );
}
