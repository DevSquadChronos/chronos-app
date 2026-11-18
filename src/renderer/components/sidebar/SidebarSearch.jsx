import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/renderer/components/ui/input.jsx';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { LOAD_STATUS } from '@/renderer/lib/status';

export default function SidebarSearch({ ref }) {
    const { t } = useTranslation();
    const { taskList, newTask } = useTimerWorkspace();
    const { search: value, onSearchChange: onChange, status, noMatches, searchTerm } = taskList;

    if (status === LOAD_STATUS.EMPTY) {
        return null;
    }

    return (
        <div className="relative px-3 pt-1 pb-4">
            <Search className="pointer-events-none absolute top-[calc(50%-6px)] left-7 size-4 -translate-y-1/2 text-sidenav-icon" />
            <Input
                ref={ref}
                type="text"
                placeholder={t('sidebar.search.placeholder')}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter' || !noMatches) {
                        return;
                    }

                    event.preventDefault();
                    newTask.openNewTask(searchTerm, true);
                }}
                className="h-10 border-sidenav-field-border bg-sidenav-field pr-10 pl-10 text-sm text-white placeholder:text-sidenav-text-faint focus-visible:border-brand-thistle focus-visible:ring-brand-thistle/25 dark:bg-sidenav-field"
            />
            {value && (
                <button
                    type="button"
                    aria-label={t('sidebar.search.clear')}
                    onClick={() => onChange('')}
                    className="absolute top-[calc(50%-6px)] right-6 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-sidenav-icon transition-colors hover:bg-white/10 hover:text-white"
                >
                    <X className="size-4" />
                </button>
            )}
        </div>
    );
}
