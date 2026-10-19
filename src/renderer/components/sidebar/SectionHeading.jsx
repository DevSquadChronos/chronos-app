export default function SectionHeading({ title, meta, action }) {
    return (
        <div className="mb-1 flex items-center justify-between gap-2 border-b border-border px-3 pt-1 pb-2">
            <h2 className="flex min-w-0 items-baseline gap-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                <span>{title}</span>
                {meta && <span className="font-normal tracking-normal normal-case">{meta}</span>}
            </h2>

            {action}
        </div>
    );
}
