import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    Command,
    CommandEmpty,
    CommandInput,
    CommandItem,
    CommandList
} from '@/renderer/components/ui/command';

function matches(_value, search, keywords = []) {
    const query = search.trim().toLowerCase();

    return keywords.some((keyword) => keyword.toLowerCase().includes(query)) ? 1 : 0;
}

export default function TraySearch({ tasks, onPick, onBack }) {
    const { t } = useTranslation();

    function handleKeyDown(event) {
        if (event.key !== 'Escape') {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        onBack();
    }

    // Back sits outside Command: cmdk turns Enter anywhere inside it into "pick the highlighted task".
    return (
        <div
            role="presentation"
            onKeyDown={handleKeyDown}
            className="w-[280px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-popup"
        >
            <button
                type="button"
                onClick={onBack}
                aria-keyshortcuts="Escape"
                className="flex h-6 w-full items-center gap-1 rounded-[5px] px-1.5 text-left text-[13px] text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
            >
                <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
                {t('tray.back')}
                <span aria-hidden="true" className="ml-auto pl-3 text-[11px]">
                    esc
                </span>
            </button>
            <Command loop filter={matches}>
                <CommandInput
                    autoFocus
                    placeholder={t('tray.searchProjectsTasks')}
                    className="text-[13px]"
                />
                <CommandList className="max-h-[320px] pt-1">
                    <CommandEmpty className="py-4 text-center text-[13px] text-muted-foreground">
                        {t('tray.noMatchingTasks')}
                    </CommandEmpty>
                    {tasks.map((task) => (
                        <CommandItem
                            key={task.id}
                            value={String(task.id)}
                            keywords={[task.title, task.projectName]}
                            onSelect={() => onPick(task)}
                            className="group flex-col items-start gap-0 rounded-[5px] px-2.5 py-1 text-[13px] data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground"
                        >
                            <span className="w-full truncate">{task.title}</span>
                            <span className="w-full truncate text-[11px] text-muted-foreground group-data-[selected=true]:text-primary-foreground/80">
                                {task.projectName}
                            </span>
                        </CommandItem>
                    ))}
                </CommandList>
            </Command>
        </div>
    );
}
