import {
    Download,
    HelpCircle,
    Image,
    LayoutGrid,
    LogOut,
    Moon,
    Settings,
    Sun,
    Timer
} from 'lucide-react';
import { cn } from '@/lib/utils';
import SignOutConfirmDialog from '@/components/auth/SignOutConfirmDialog';
import UserAvatar from '@/components/user-avatar';

function displayNameFromEmail(email) {
    if (!email) return '';

    return email
        .split('@')[0]
        .split(/[._-]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(' ');
}

function RailButton({ label, icon: Icon, active = false, onClick }) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            onClick={onClick}
            className={cn(
                'flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground',
                active && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
            )}
        >
            <Icon className="size-5" />
        </button>
    );
}

export default function IconRail({ email, name, avatar, dark, onToggleDark, onSignedOut }) {
    return (
        <nav className="flex w-16 shrink-0 flex-col items-center gap-4 border-r border-sidebar-border bg-card py-4">
            <UserAvatar
                user={{ name: name || displayNameFromEmail(email), avatar }}
                size="lg"
                fallbackClassName="bg-primary text-primary-foreground"
            />

            <div className="flex flex-1 flex-col items-center gap-1">
                <RailButton label="Timer" icon={Timer} active onClick={() => {}} />
                <RailButton label="Dashboard" icon={LayoutGrid} onClick={() => {}} />
                <RailButton label="Gallery" icon={Image} onClick={() => {}} />
                <RailButton label="Settings" icon={Settings} onClick={() => {}} />
                <RailButton label="Download" icon={Download} onClick={() => {}} />
            </div>

            <div className="flex flex-col items-center gap-1 border-t border-sidebar-border pt-2">
                <RailButton label="Help" icon={HelpCircle} onClick={() => {}} />
                <RailButton
                    label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                    icon={dark ? Sun : Moon}
                    onClick={onToggleDark}
                />
                <SignOutConfirmDialog
                    onSignedOut={onSignedOut}
                    trigger={
                        <span
                            role="button"
                            tabIndex={0}
                            title="Sign out"
                            aria-label="Sign out"
                            className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        >
                            <LogOut className="size-5" />
                        </span>
                    }
                />
            </div>
        </nav>
    );
}
