import { cn } from '@/renderer/lib/utils';

export default function SectionHeading({ title, meta, action, rule = false }) {
    return (
        <div
            className={cn(
                'mb-1 flex items-center justify-between gap-2 px-3 pb-1.5',
                rule ? 'mt-1 border-t border-sidenav-rule pt-4' : 'pt-1'
            )}
        >
            <h2 className="flex min-w-0 items-baseline gap-1.5 text-xs font-bold tracking-[0.08em] text-sidenav-text-eyebrow uppercase">
                <span>{title}</span>
                {meta && (
                    <span className="truncate font-semibold tracking-normal text-sidenav-text-faint normal-case">
                        {meta}
                    </span>
                )}
            </h2>

            {action}
        </div>
    );
}
