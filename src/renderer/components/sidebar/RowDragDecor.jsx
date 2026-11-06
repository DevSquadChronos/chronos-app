import { GripVertical } from 'lucide-react';

export default function RowDragDecor({ draggable, dragging, dropIndicator }) {
    return (
        <>
            {draggable && (
                <span
                    data-testid="drag-grip"
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 -left-3 -translate-y-1/2 cursor-grab text-sidenav-icon opacity-0 transition-opacity group-hover:opacity-100"
                >
                    <GripVertical className="size-3.5" />
                </span>
            )}

            {dropIndicator === 'before' && (
                <span
                    data-testid="drop-line-before"
                    className="pointer-events-none absolute inset-x-0 -top-0.5 z-20 h-0.5 rounded-full bg-brand-electric shadow-[0_0_8px_var(--color-brand-electric)]"
                />
            )}

            {dropIndicator === 'after' && (
                <span
                    data-testid="drop-line-after"
                    className="pointer-events-none absolute inset-x-0 -bottom-0.5 z-20 h-0.5 rounded-full bg-brand-electric shadow-[0_0_8px_var(--color-brand-electric)]"
                />
            )}

            {dragging && (
                <span
                    data-testid="drag-placeholder"
                    className="pointer-events-none absolute inset-0 z-10 rounded-xl border border-dashed border-sidenav-field-border bg-white/5"
                />
            )}
        </>
    );
}
