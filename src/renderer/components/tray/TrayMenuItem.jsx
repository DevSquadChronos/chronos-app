import { cn } from '@/renderer/lib/utils';

export default function TrayMenuItem({ className, ...props }) {
    return (
        <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={cn(
                'flex h-8 w-full items-center justify-between gap-1.5 rounded px-2 pl-4 text-left text-xs font-normal text-slate-600 transition-colors outline-none dark:text-slate-300',
                'not-aria-disabled:hover:bg-indigo-50 not-aria-disabled:focus-visible:bg-indigo-50 dark:not-aria-disabled:hover:bg-indigo-400/20 dark:not-aria-disabled:focus-visible:bg-indigo-400/20',
                'aria-expanded:bg-indigo-50 aria-[current=true]:bg-indigo-50 aria-[current=true]:font-medium aria-[current=true]:text-slate-700 dark:aria-expanded:bg-indigo-400/20 dark:aria-[current=true]:bg-indigo-400/20 dark:aria-[current=true]:text-slate-100',
                'aria-disabled:cursor-default',
                className
            )}
            {...props}
        />
    );
}
