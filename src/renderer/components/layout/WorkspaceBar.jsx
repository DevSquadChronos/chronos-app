import { Info, User } from 'lucide-react';
import OrganizationSwitcher from '@/components/layout/OrganizationSwitcher';

export default function WorkspaceBar({
    organizations,
    activeOrganizationId,
    onSelectOrganization,
    email
}) {
    return (
        <div className="flex items-center justify-between border-b border-border px-6 py-3">
            <div className="flex items-center gap-4">
                <OrganizationSwitcher
                    organizations={organizations}
                    activeOrganizationId={activeOrganizationId}
                    onSelect={onSelectOrganization}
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
