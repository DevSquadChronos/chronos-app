import { useId } from 'react';
import TrayMenuItem from './TrayMenuItem';
import TrayRecentItem from './TrayRecentItem';

export default function TrayRecentList({ recent, tasksUnavailable, onSelect }) {
    const headingId = useId();

    if (tasksUnavailable) {
        return (
            <TrayMenuItem aria-disabled="true" className="text-muted-foreground">
                Unable to load tasks
            </TrayMenuItem>
        );
    }

    if (recent.length === 0) return null;

    return (
        <div role="group" aria-labelledby={headingId} className="flex flex-col gap-2">
            <p
                id={headingId}
                className="text-[11px] leading-4 font-semibold tracking-[0.3px] text-slate-400 uppercase"
            >
                Recently timed
            </p>
            {recent.map((task) => (
                <TrayRecentItem key={task.id} task={task} onSelect={onSelect} />
            ))}
        </div>
    );
}
