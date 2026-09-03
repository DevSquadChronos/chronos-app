import { Info, User } from 'lucide-react';
import WorkspaceSwitcher from '@/components/layout/WorkspaceSwitcher';

export default function WorkspaceBar({ workspaces, activeWorkspaceId, onSelectWorkspace, email }) {
    return (
        <div className="flex items-center justify-between border-b border-border px-6 py-3">
            <div className="flex items-center gap-4">
                <WorkspaceSwitcher
                    workspaces={workspaces}
                    activeWorkspaceId={activeWorkspaceId}
                    onSelect={onSelectWorkspace}
                />

                {email && (
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <User className="size-4" />
                        {email}
                    </span>
                )}
            </div>

            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Info className="size-4" />
                Worked Today:
                <span className="font-medium text-foreground">0m</span>
            </div>
        </div>
    );
}
