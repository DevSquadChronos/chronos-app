import { Card } from '@/renderer/components/ui/card';
import { Skeleton } from '@/renderer/components/ui/skeleton';
import { cn } from '@/renderer/lib/utils';
import { formatDurationShort } from '@/renderer/lib/utils';

const CARD_CLASSES = 'gap-0 px-5 py-5';

export function StatCardSkeleton() {
    return (
        <Card className={CARD_CLASSES}>
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mt-3 h-8 w-24" />
            <Skeleton className="mt-2 h-4 w-40" />
        </Card>
    );
}

export default function StatCard({ label, valueMs, note = null, className }) {
    return (
        <Card className={cn(CARD_CLASSES, className)}>
            <p className="text-base font-semibold text-muted-foreground">{label}</p>
            <p className="mt-3 text-2xl font-bold tracking-[-0.025em] tabular-nums">
                {formatDurationShort(valueMs) || '0m'}
            </p>
            {note && <p className="mt-2 text-sm text-muted-foreground">{note}</p>}
        </Card>
    );
}
