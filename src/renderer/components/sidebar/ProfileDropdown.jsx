import { ChevronsUpDown, LogOut, Moon, Settings, Sun } from 'lucide-react';
import UserAvatar from '@/components/user-avatar';
import SignOutConfirmDialog from '@/components/auth/SignOutConfirmDialog';
import { cn } from '@/lib/utils';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

export default function ProfileDropdown({
    email,
    name,
    avatar,
    dark,
    onToggleDark,
    onSignedOut,
    compact = false,
    onOpenChange,
    ref
}) {
    const ThemeIcon = dark ? Sun : Moon;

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
    );
}
