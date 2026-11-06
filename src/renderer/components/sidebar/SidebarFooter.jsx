import { cn } from '@/renderer/lib/utils';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import ThemeSwitcher, {
    THEME_OPTIONS,
    themeOptionLabel
} from '@/renderer/components/theme/ThemeSwitcher';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger
} from '@/renderer/components/ui/dropdown-menu';
import ProfileDropdown from './ProfileDropdown';

function ThemeRow() {
    return (
        <div className="flex h-10 items-center justify-between px-3">
            <span className="text-[13px] font-semibold text-sidenav-text-item">Theme</span>
            <ThemeSwitcher variant="sidenav" />
        </div>
    );
}

function ThemeMenu() {
    const { preference, systemDark, setPreference } = useColorScheme();
    const current = THEME_OPTIONS.find((option) => option.value === preference);
    const Icon = current.icon;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    aria-label={`Theme: ${themeOptionLabel(preference, systemDark)}`}
                    className="flex size-10 items-center justify-center rounded-xl text-sidenav-text-item transition-colors outline-none hover:bg-white/8 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
                >
                    <Icon className="size-4 shrink-0 text-sidenav-icon" aria-hidden="true" />
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent side="right" align="end" sideOffset={8}>
                <DropdownMenuRadioGroup value={preference} onValueChange={setPreference}>
                    {THEME_OPTIONS.map(({ value, icon: OptionIcon }) => (
                        <DropdownMenuRadioItem key={value} value={value}>
                            <OptionIcon aria-hidden="true" />
                            {themeOptionLabel(value, systemDark)}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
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
            {compact ? <ThemeMenu /> : <ThemeRow />}
            <ProfileDropdown
                ref={triggerRef}
                compact={compact}
                onOpenChange={onProfileMenuOpenChange}
            />
        </div>
    );
}
