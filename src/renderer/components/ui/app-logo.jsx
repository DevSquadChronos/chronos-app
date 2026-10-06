import logoDark from '@/renderer/images/logo-dark.png';
import logoWhite from '@/renderer/images/logo-white.png';
import { cn } from '@/renderer/lib/utils';

const BADGE_SIZE_CLASSES = {
    sm: 'size-11',
    md: 'size-[52px]',
    lg: 'size-[106px]'
};

const ICON_SIZE_CLASSES = {
    sm: 'size-7',
    md: 'size-[33px]',
    lg: 'size-[67px]'
};

const TEXT_SIZE_CLASSES = {
    sm: 'text-xs',
    md: 'text-xl',
    lg: 'text-2xl'
};

export default function AppLogo({ variant, size = 'md', showText = true, className }) {
    const isColored = variant === 'colored';

    return (
        <div className={cn('flex items-center gap-3', className)}>
            <div
                className={cn(
                    'flex shrink-0 items-center justify-center rounded-full',
                    BADGE_SIZE_CLASSES[size],
                    isColored ? 'bg-indigo-800' : 'bg-white'
                )}
            >
                <img
                    src={isColored ? logoWhite : logoDark}
                    alt=""
                    className={ICON_SIZE_CLASSES[size]}
                />
            </div>
            {showText && (
                <span
                    className={cn(
                        'font-bold',
                        TEXT_SIZE_CLASSES[size],
                        isColored ? 'text-slate-900' : 'text-white'
                    )}
                >
                    Chronos
                </span>
            )}
        </div>
    );
}
