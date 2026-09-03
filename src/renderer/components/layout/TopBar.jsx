import { Play } from 'lucide-react';

export default function TopBar() {
    return (
        <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
            <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold tracking-tight">Not tracking</h1>
                <p className="truncate text-sm text-muted-foreground">
                    Pick a task below to start the timer
                </p>
            </div>

            <div className="flex shrink-0 items-center gap-4">
                <span className="font-mono text-2xl font-semibold tabular-nums sm:text-3xl">
                    00:00:00
                </span>
                <button
                    type="button"
                    aria-label="Start timer"
                    className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                    <Play className="size-5 fill-current" />
                </button>
            </div>
        </header>
    );
}
