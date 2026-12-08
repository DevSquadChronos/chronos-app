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
                'flex size-8 shrink-0 items-center justify-center rounded-full transition-[color,background-color,opacity] outline-none hover:bg-white/10 focus-visible:bg-white/10 focus-visible:ring-2 focus-visible:ring-brand-electric',
                pinned
                    ? 'text-brand-thistle'
                    : 'text-sidenav-icon opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-white focus-visible:opacity-100'
            )}
        >
            <Pin className="size-4" fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
    );
}
