import { ChevronsUpDown, Info, User } from 'lucide-react';

export default function WorkspaceBar({ workspace, email }) {
    return (
        <div className="flex items-center justify-between border-b border-border px-6 py-3">
            <div className="flex items-center gap-4">
                <button
                    type="button"
                    className="flex items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
                >
                    {workspace}
                    <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </button>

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
