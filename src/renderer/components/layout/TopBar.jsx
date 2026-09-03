import { Play } from 'lucide-react';

export default function TopBar() {
    return (
        <header className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
                <h1 className="text-xl font-semibold tracking-tight">Not tracking</h1>
                <p className="text-sm text-muted-foreground">
                    Pick a task below to start the timer
                </p>
            </div>

            <div className="flex items-center gap-4">
                <span className="font-mono text-3xl font-semibold tabular-nums">00:00:00</span>
                <button
                    type="button"
                    aria-label="Start timer"
                    className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                    <Play className="size-5 fill-current" />
                </button>
            </div>
        </header>
    );
}
