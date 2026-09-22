import { ChevronsUpDown, LogOut, Moon, Settings, Sun } from 'lucide-react';
import UserAvatar from '@/components/user-avatar';
import SignOutConfirmDialog from '@/components/auth/SignOutConfirmDialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { displayNameFromEmail } from '@/lib/utils';

export default function SidebarFooter({ email, name, avatar, dark, onToggleDark, onSignedOut }) {
    const displayName = name || displayNameFromEmail(email);
    const ThemeIcon = dark ? Sun : Moon;

    return (
        <div className="border-t border-border p-2">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-md p-2 text-left transition-colors hover:bg-indigo-50 dark:hover:bg-indigo-400/20"
                    >
                        <UserAvatar user={{ name: displayName, avatar }} size="sm" />
                        <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm font-medium text-foreground">
                                {displayName}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{email}</span>
                        </span>
                        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="start" sideOffset={4} className="w-56">
                    <DropdownMenuItem onSelect={() => {}}>
                        <Settings />
                        Settings
                    </DropdownMenuItem>

                    <DropdownMenuItem
                        onSelect={(event) => {
                            event.preventDefault();
                            onToggleDark?.();
                        }}
                    >
                        <ThemeIcon />
                        {dark ? 'Switch to light mode' : 'Switch to dark mode'}
                    </DropdownMenuItem>

                    <DropdownMenuSeparator />

                    <SignOutConfirmDialog
                        onSignedOut={onSignedOut}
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
        </div>
    );
}
