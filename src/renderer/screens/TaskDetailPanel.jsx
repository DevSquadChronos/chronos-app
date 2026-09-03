import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function TaskDetailPanel({ task }) {
    return (
        <section className="flex-1 overflow-auto p-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                <span className="truncate text-sm font-medium text-card-foreground">
                    {task.name}
                </span>

                <div className="flex shrink-0 items-center gap-3">
                    <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                        {task.project}
                    </span>
                    <Star
                        className={cn(
                            'size-4 text-muted-foreground',
                            task.starred && 'fill-current text-yellow-500'
                        )}
                    />
                </div>
            </div>
        </section>
    );
}
