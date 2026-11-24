import { ChevronsUpDown, Globe, LogOut } from 'lucide-react';
import { useState } from 'react';
import SignOutConfirmDialog from '@/renderer/components/auth/SignOutConfirmDialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/renderer/components/ui/dropdown-menu';
import UserAvatar from '@/renderer/components/ui/user-avatar';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { cn } from '@/renderer/lib/utils';
import TimezoneDialog from './TimezoneDialog';

export default function ProfileDropdown({ compact = false, onOpenChange, ref }) {
    const { name, email, avatar, signOut } = useAuth();
    const [timezoneOpen, setTimezoneOpen] = useState(false);

    return (
        <>
            <DropdownMenu onOpenChange={onOpenChange}>
                <DropdownMenuTrigger asChild>
                    <button
                        ref={ref}
                        type="button"
                        aria-label={compact ? `${name} account menu` : undefined}
                        className={cn(
                            'flex h-auto min-h-12 items-center gap-2.5 rounded-xl py-2 text-left outline-hidden transition-colors hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-brand-electric',
                            compact ? 'w-fit justify-center px-2' : 'w-full px-2'
                        )}
                    >
                        <UserAvatar user={{ name, avatar }} size={compact ? 'lg' : 'default'} />
                        {!compact && (
                            <>
                                <span className="grid flex-1 gap-0.5 text-left leading-tight">
                                    <span className="truncate text-[13px] font-semibold text-white">
                                        {name}
                                    </span>
                                    <span className="truncate text-xs text-sidenav-text-faint">
                                        {email}
                                    </span>
                                </span>
                                <ChevronsUpDown className="ml-auto size-4 shrink-0 text-sidenav-icon" />
                            </>
                        )}
                    </button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="start" sideOffset={4} className="min-w-56 rounded-lg">
                    <DropdownMenuLabel className="p-0 font-normal">
                        <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                            <UserAvatar user={{ name, avatar }} />
                            <div className="grid flex-1 text-left leading-tight">
                                <span className="truncate text-sm font-medium">{name}</span>
                                <span className="truncate text-xs text-muted-foreground">
                                    {email}
                                </span>
                            </div>
                        </div>
                    </DropdownMenuLabel>

                    <DropdownMenuSeparator />

                    <DropdownMenuItem onSelect={() => setTimezoneOpen(true)}>
                        <Globe />
                        Timezone
                    </DropdownMenuItem>

                    <SignOutConfirmDialog
                        onSignedOut={signOut}
                        trigger={
                            <DropdownMenuItem
                                variant="destructive"
                                onSelect={(event) => event.preventDefault()}
                            >
                                <LogOut />
                                Log out
                            </DropdownMenuItem>
                        }
                    />
                </DropdownMenuContent>
            </DropdownMenu>
            {timezoneOpen && <TimezoneDialog open onOpenChange={setTimezoneOpen} />}
        </>
    );
}
