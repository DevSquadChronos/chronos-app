import { cn } from '@/renderer/lib/utils';

export default function TrayMenuItem({ shortcut, className, children, ...props }) {
    return (
        <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-keyshortcuts={shortcut?.replace('⌘', 'Meta+')}
            className={cn(
                'group/item flex h-6 w-full shrink-0 items-center gap-1.5 rounded-[5px] px-2.5 text-left text-[13px] text-popover-foreground outline-none',
                'not-aria-disabled:hover:bg-primary not-aria-disabled:hover:text-primary-foreground not-aria-disabled:focus-visible:bg-primary not-aria-disabled:focus-visible:text-primary-foreground',
                'aria-disabled:cursor-default aria-disabled:text-muted-foreground',
                className
            )}
            {...props}
        >
            {children}
            {shortcut && (
                <span
                    aria-hidden="true"
                    className="ml-auto shrink-0 pl-3 text-muted-foreground group-hover/item:text-primary-foreground/80 group-focus-visible/item:text-primary-foreground/80"
                >
                    {shortcut}
                </span>
            )}
        </button>
    );
}
