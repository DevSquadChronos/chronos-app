import { cn } from '@/renderer/lib/utils';

export default function TrayMenuItem({ className, ...props }) {
    return (
        <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={cn(
                'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none',
                'hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground',
                'aria-disabled:cursor-default aria-disabled:hover:bg-transparent aria-disabled:hover:text-inherit',
                className
            )}
            {...props}
        />
    );
}
