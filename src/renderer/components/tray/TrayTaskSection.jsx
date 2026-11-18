import { useId } from 'react';
import { formatDurationShort, formatElapsedCompact, formatLastTimed } from '@/renderer/lib/utils';
import TraySeparator from './TraySeparator';
import TrayTaskRow from './TrayTaskRow';

function trailingValue(row, activeElapsedMs) {
    if (row.active) {
        return formatElapsedCompact(activeElapsedMs);
    }

    if (row.todayMs > 0) {
        return formatDurationShort(row.todayMs) || '0m';
    }

    if (row.lastTrackedAt) {
        return formatLastTimed(row.lastTrackedAt);
    }

    return '';
}

export default function TrayTaskSection({ label, rows, activeElapsedMs, onPick }) {
    const headingId = useId();

    if (rows.length === 0) {
        return null;
    }

    return (
        <>
            <TraySeparator />
            <div role="group" aria-labelledby={headingId} className="flex flex-col">
                <p
                    id={headingId}
                    className="px-2.5 pt-0.5 pb-0.5 text-[11px] leading-4 font-semibold text-muted-foreground"
                >
                    {label}
                </p>
                {rows.map((row) => (
                    <TrayTaskRow
                        key={row.id}
                        row={row}
                        value={trailingValue(row, activeElapsedMs)}
                        onPick={onPick}
                    />
                ))}
            </div>
        </>
    );
}
