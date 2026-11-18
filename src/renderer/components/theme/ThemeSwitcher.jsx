import { cva } from 'class-variance-authority';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';
import { cn } from '@/renderer/lib/utils';

export const THEME_OPTIONS = [
    { value: 'light', icon: Sun },
    { value: 'dark', icon: Moon },
    { value: 'system', icon: Monitor }
];

export function themeOptionLabel(value, systemDark, t) {
    if (value === 'system') {
        return t('theme.system', {
            mode: systemDark ? t('theme.modeDark') : t('theme.modeLight')
        });
    }

    return value === 'dark' ? t('theme.dark') : t('theme.light');
}

const groupVariants = cva('inline-flex items-center gap-0.5 rounded-full p-0.5', {
    variants: {
        variant: {
            sidenav: 'bg-white/8',
            surface: 'bg-white/70 dark:bg-white/8'
        }
    },
    defaultVariants: { variant: 'sidenav' }
});

const itemVariants = cva(
    'inline-flex h-[30px] w-[34px] items-center justify-center rounded-full transition-colors duration-[120ms] outline-none focus-visible:ring-2',
    {
        variants: {
            variant: {
                sidenav:
                    'text-sidenav-text-muted hover:bg-white/8 hover:text-white focus-visible:ring-brand-electric data-[state=on]:bg-white/15 data-[state=on]:text-white',
                surface:
                    'text-[#4A5168] hover:text-oxford focus-visible:ring-tekhelet-2 data-[state=on]:bg-white data-[state=on]:text-oxford data-[state=on]:shadow-sm dark:text-[#B8BCCB] dark:hover:text-[#F2F0F7] dark:focus-visible:ring-electric dark:data-[state=on]:bg-white/12 dark:data-[state=on]:text-[#F2F0F7]'
            }
        },
        defaultVariants: { variant: 'sidenav' }
    }
);

export default function ThemeSwitcher({ variant, className }) {
    const { t } = useTranslation();
    const { preference, systemDark, setPreference } = useColorScheme();

    return (
        <ToggleGroup.Root
            type="single"
            aria-label={t('theme.ariaLabel')}
            value={preference}
            onValueChange={(value) => value && setPreference(value)}
            className={cn(groupVariants({ variant }), className)}
        >
            {THEME_OPTIONS.map(({ value, icon: Icon }) => {
                const label = themeOptionLabel(value, systemDark, t);

                return (
                    <ToggleGroup.Item
                        key={value}
                        value={value}
                        aria-label={label}
                        title={label}
                        className={itemVariants({ variant })}
                    >
                        <Icon className="size-4" aria-hidden="true" />
                    </ToggleGroup.Item>
                );
            })}
        </ToggleGroup.Root>
    );
}
