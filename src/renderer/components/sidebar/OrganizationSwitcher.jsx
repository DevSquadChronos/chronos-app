import { Building2, Check, ChevronsUpDown } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuShortcut,
    DropdownMenuTrigger
} from '@/renderer/components/ui/dropdown-menu';
import { cn } from '@/renderer/lib/utils';

export default function OrganizationSwitcher({ organizations, activeOrganizationId, onSelect }) {
    const activeOrganization = organizations.find(
        (organization) => organization.id === activeOrganizationId
    );

    if (!activeOrganization) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md border border-slate-200 p-2 text-left transition-colors hover:border-transparent hover:bg-indigo-50 dark:border-slate-700 dark:hover:bg-indigo-400/20"
                >
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-sidebar-primary text-sidebar-primary-foreground">
                        <Building2 className="size-5" />
                    </div>
                    <span className="grid flex-1 gap-0.5 text-left leading-tight">
                        <span className="truncate text-sm font-medium text-foreground">
                            {activeOrganization.name}
                        </span>
                        <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                            Organization
                        </span>
                    </span>
                    <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" sideOffset={4} className="w-64">
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Organizations
                </DropdownMenuLabel>

                {organizations.map((organization) => {
                    const isActive = organization.id === activeOrganizationId;

                    return (
                        <DropdownMenuItem
                            key={organization.id}
                            className={cn('gap-2', isActive && 'bg-accent text-accent-foreground')}
                            onSelect={(event) => {
                                if (isActive) {
                                    event.preventDefault();
                                    return;
                                }
                                onSelect?.(organization.id);
                            }}
                        >
                            <span className="flex-1 truncate">{organization.name}</span>
                            <DropdownMenuShortcut className="max-w-24 truncate text-[11px] capitalize">
                                {organization.role}
                            </DropdownMenuShortcut>
                            {isActive && <Check className="size-4" />}
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
