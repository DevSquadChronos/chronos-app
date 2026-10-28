import { Moon, Sun } from 'lucide-react';
import { useColorScheme } from '@/renderer/contexts/ColorSchemeProvider';

export default function SignInThemeToggle() {
    const { scheme, toggleScheme } = useColorScheme();
    const isDark = scheme === 'dark';
    const Icon = isDark ? Sun : Moon;

    return (
        <button
            type="button"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="absolute top-5 right-5 z-10 inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold text-[#4A5168] transition-colors duration-[120ms] outline-none hover:bg-white hover:text-oxford focus-visible:ring-2 focus-visible:ring-tekhelet-2 dark:text-[#B8BCCB] dark:hover:bg-white/8 dark:hover:text-[#F2F0F7] dark:focus-visible:ring-electric"
            onClick={toggleScheme}
        >
            <Icon className="size-4" />
            {isDark ? 'Light mode' : 'Dark mode'}
        </button>
    );
}
