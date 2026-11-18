import ThemeSwitcher, {
    THEME_OPTIONS,
    themeOptionLabel
} from '@/renderer/components/theme/ThemeSwitcher';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import { cn } from '@/renderer/lib/utils';
import ProfileDropdown from './ProfileDropdown';

function ThemeRow() {
    return (
        <div className="flex h-10 items-center justify-between gap-2 pr-1 pl-2.5">
            <span className="text-sm font-medium whitespace-nowrap text-sidenav-text-muted">
                Theme
            </span>
            <ThemeSwitcher variant="sidenav" />
        </div>
    );
}

function ThemeCycleButton() {
    const { preference, systemDark, setPreference } = useColorScheme();
    const index = THEME_OPTIONS.findIndex((option) => option.value === preference);
    const { icon: Icon } = THEME_OPTIONS[index];
    const next = THEME_OPTIONS[(index + 1) % THEME_OPTIONS.length].value;
    const tip = `Theme: ${themeOptionLabel(preference, systemDark)}`;

    return (
        <button
            type="button"
            aria-label={`${tip}. Change to ${themeOptionLabel(next, systemDark)}`}
            title={tip}
            onClick={() => setPreference(next)}
            className="flex size-10 items-center justify-center rounded-xl text-sidenav-text-muted transition-colors outline-none hover:bg-white/8 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
        >
            <Icon className="size-[18px] shrink-0 text-sidenav-icon" aria-hidden="true" />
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
            {compact ? <ThemeCycleButton /> : <ThemeRow />}
            <ProfileDropdown
                ref={triggerRef}
                compact={compact}
                onOpenChange={onProfileMenuOpenChange}
            />
        </div>
    );
}
