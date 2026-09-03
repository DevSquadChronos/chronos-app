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

export default function WorkspaceSwitcher({ workspaces, activeWorkspaceId, onSelect }) {
    const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId);

    if (!activeWorkspace) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" type="button">
                    <Building2 className="size-4 text-muted-foreground" />
                    {activeWorkspace.name}
                    <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" sideOffset={4} className="w-64">
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Workspaces
                </DropdownMenuLabel>

                {workspaces.map((workspace) => {
                    const isActive = workspace.id === activeWorkspaceId;

                    return (
                        <DropdownMenuItem
                            key={workspace.id}
                            className={cn('gap-2', isActive && 'bg-accent text-accent-foreground')}
                            onSelect={(event) => {
                                event.preventDefault();
                                onSelect?.(workspace.id);
                            }}
                        >
                            <span className="flex-1 truncate">{workspace.name}</span>
                            <DropdownMenuShortcut className="max-w-24 truncate text-[11px] capitalize">
                                {workspace.role}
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
                    <span className="font-medium text-muted-foreground">Add workspace</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
