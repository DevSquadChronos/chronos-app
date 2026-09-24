import { ChevronsUpDown, LogOut, Moon, Settings, Sun } from 'lucide-react';
import UserAvatar from '@/renderer/components/ui/user-avatar';
import SignOutConfirmDialog from '@/renderer/components/auth/SignOutConfirmDialog';
import { cn } from '@/renderer/lib/utils';
import { useAuth } from '@/renderer/contexts/AuthProvider';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/renderer/components/ui/dropdown-menu';

export default function ProfileDropdown({ compact = false, onOpenChange, ref }) {
    const { name, email, avatar, signOut } = useAuth();
    const { scheme, toggleScheme } = useColorScheme();
    const ThemeIcon = scheme === 'dark' ? Sun : Moon;

    return (
        <DropdownMenu onOpenChange={onOpenChange}>
            <DropdownMenuTrigger asChild>
                <button
                    ref={ref}
                    type="button"
                    aria-label={compact ? `${name} account menu` : undefined}
                    className={cn(
                        'flex h-auto min-h-12 items-start gap-2 rounded-md py-2 text-left outline-hidden transition-colors hover:border-transparent hover:bg-indigo-50 dark:hover:bg-indigo-400/20',
                        compact
                            ? 'w-fit justify-center px-2'
                            : 'w-full border border-slate-200 pr-2 pl-2 dark:border-slate-700'
                    )}
                >
                    <UserAvatar
                        user={{ name, avatar }}
                        square
                        size={compact ? 'lg' : 'default'}
                        className="rounded-sm"
                        fallbackClassName="rounded-sm"
                    />
                    {!compact && (
                        <>
                            <span className="grid flex-1 gap-0.5 text-left leading-tight">
                                <span className="truncate text-sm font-medium text-foreground">
                                    {name}
                                </span>
                                <span className="truncate text-xs tracking-[0.3px] text-slate-500 dark:text-slate-400">
                                    {email}
                                </span>
                            </span>
                            <ChevronsUpDown className="ml-auto size-4 shrink-0 self-center text-muted-foreground" />
                        </>
                    )}
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" sideOffset={4} className="min-w-56 rounded-lg">
                <DropdownMenuLabel className="p-0 font-normal">
                    <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                        <UserAvatar
                            user={{ name, avatar }}
                            square
                            className="rounded-sm"
                            fallbackClassName="rounded-sm"
                        />
                        <div className="grid flex-1 text-left leading-tight">
                            <span className="truncate text-sm font-medium">{name}</span>
                            <span className="truncate text-xs text-muted-foreground">{email}</span>
                        </div>
                    </div>
                </DropdownMenuLabel>

                <DropdownMenuSeparator />

                <DropdownMenuItem onSelect={() => {}}>
                    <Settings />
                    Settings
                </DropdownMenuItem>

                <DropdownMenuItem
                    onSelect={(event) => {
                        event.preventDefault();
                        toggleScheme();
                    }}
                >
                    <ThemeIcon />
                    {scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                </DropdownMenuItem>

                <DropdownMenuSeparator />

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
    );
}
