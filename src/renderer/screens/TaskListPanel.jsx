import { useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input.jsx';

function SidebarItem({ label, active = false }) {
    return (
        <button
            type="button"
            className={cn(
                'w-full truncate rounded-md px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent',
                active && 'bg-accent'
            )}
        >
            {label}
        </button>
    );
}

export default function TaskListPanel({ projects }) {
    const [projectsOpen, setProjectsOpen] = useState(true);

    return (
        <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-border xl:w-72">
            <div className="relative p-3">
                <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    type="text"
                    placeholder="Search projects & tasks"
                    disabled
                    className="py-2 pr-3 pl-9"
                />
            </div>

            <div className="flex flex-col gap-1 px-3">
                <SidebarItem label="Recently Timed Tasks" active />
                <SidebarItem label="Starred Tasks" />
            </div>

            <Collapsible open={projectsOpen} onOpenChange={setProjectsOpen} className="mt-4 px-3">
                <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Projects
                    {projectsOpen ? (
                        <ChevronUp className="size-3.5" />
                    ) : (
                        <ChevronDown className="size-3.5" />
                    )}
                </CollapsibleTrigger>

                <CollapsibleContent className="mt-1 flex flex-col gap-1">
                    {projects.map((project) => (
                        <SidebarItem key={project} label={project} />
                    ))}
                </CollapsibleContent>
            </Collapsible>
        </aside>
    );
}
