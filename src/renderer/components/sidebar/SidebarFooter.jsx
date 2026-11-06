import { Moon, Sun } from 'lucide-react';
import { cn } from '@/renderer/lib/utils';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import ProfileDropdown from './ProfileDropdown';

function ThemeToggle({ compact }) {
    const { scheme, toggleScheme } = useColorScheme();
    const dark = scheme === 'dark';
    const Icon = dark ? Sun : Moon;

    return (
        <button
            type="button"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleScheme}
            className={cn(
                'flex h-10 items-center gap-2.5 rounded-xl text-[13px] font-semibold text-sidenav-text-item transition-colors outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric',
                compact ? 'w-10 justify-center' : 'w-full px-3'
            )}
        >
            <Icon className="size-4 shrink-0 text-sidenav-icon" aria-hidden="true" />
            {!compact && (dark ? 'Light mode' : 'Dark mode')}
        </button>
    );
}

export default function SidebarFooter({ compact = false, onProfileMenuOpenChange, triggerRef }) {
    return (
        <div
            className={cn(
                'flex flex-col gap-1 border-t border-sidenav-rule p-2 pb-3',
                compact && 'items-center'
            )}
        >
            <ThemeToggle compact={compact} />
            <ProfileDropdown
                ref={triggerRef}
                compact={compact}
                onOpenChange={onProfileMenuOpenChange}
            />
        </div>
    );
}
