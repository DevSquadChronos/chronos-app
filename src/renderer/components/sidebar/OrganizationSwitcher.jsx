import { Building2, Check, ChevronsUpDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
    const activeOrganization = organizations.find(
        (organization) => organization.id === activeOrganizationId
    );

    if (!activeOrganization) {
        return null;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-xl border border-sidenav-field-border bg-sidenav-field p-2 text-left transition-colors outline-none hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-brand-electric"
                >
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-gradient text-white">
                        <Building2 className="size-5" />
                    </div>
                    <span className="grid flex-1 gap-0.5 text-left leading-tight">
                        <span className="truncate text-[13px] font-semibold text-white">
                            {activeOrganization.name}
                        </span>
                        <span className="truncate text-xs text-sidenav-text-faint">
                            {t('sidebar.organization.label')}
                        </span>
                    </span>
                    <ChevronsUpDown className="ml-auto size-4 shrink-0 text-sidenav-icon" />
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" sideOffset={4} className="w-64">
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                    {t('sidebar.organization.heading')}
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
