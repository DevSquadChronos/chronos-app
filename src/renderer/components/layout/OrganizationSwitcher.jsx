import { Building2, Check, ChevronsUpDown, Plus } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button.jsx';

export default function OrganizationSwitcher({ organizations, activeOrganizationId, onSelect }) {
    const activeOrganization = organizations.find(
        (organization) => organization.id === activeOrganizationId
    );

    if (!activeOrganization) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" type="button">
                    <Building2 className="size-4 text-muted-foreground" />
                    {activeOrganization.name}
                    <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </Button>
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
                                event.preventDefault();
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

                <DropdownMenuSeparator />

                <DropdownMenuItem className="gap-2" onSelect={(event) => event.preventDefault()}>
                    <div className="flex size-6 items-center justify-center rounded-md border bg-transparent">
                        <Plus className="size-4" />
                    </div>
                    <span className="font-medium text-muted-foreground">Add organization</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
