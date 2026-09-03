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

function getInitials(email) {
    if (!email) return '';
    return email.split('@')[0].slice(0, 2).toUpperCase();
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

export default function IconRail({ email, dark, onToggleDark, onSignedOut }) {
    return (
        <nav className="flex w-16 shrink-0 flex-col items-center gap-4 border-r border-sidebar-border bg-sidebar py-4">
            <div
                className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                title={email}
            >
                {getInitials(email)}
            </div>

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
