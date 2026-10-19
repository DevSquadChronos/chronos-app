import { Pin } from 'lucide-react';
import { cn } from '@/renderer/lib/utils';

export default function PinButton({ pinned, label, onToggle }) {
    function handleClick(event) {
        event.stopPropagation();
        onToggle();
    }

    return (
        <button
            type="button"
            aria-label={label}
            aria-pressed={pinned}
            draggable={false}
            onClick={handleClick}
            className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded transition-colors outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50 dark:hover:bg-indigo-400/20 dark:focus-visible:bg-indigo-400/20',
                pinned
                    ? 'text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-300'
            )}
        >
            <Pin className="size-4" fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
    );
}
