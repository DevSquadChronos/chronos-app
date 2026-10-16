import { Pin } from 'lucide-react';

export default function PinButton({ label, disabled }) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            className="flex size-7 shrink-0 items-center justify-center rounded text-slate-400 transition-colors outline-none hover:bg-indigo-50 hover:text-indigo-600 focus-visible:bg-indigo-50 disabled:opacity-50 dark:text-slate-500 dark:hover:bg-indigo-400/20 dark:hover:text-indigo-300"
        >
            <Pin className="size-4" aria-hidden="true" />
        </button>
    );
}
