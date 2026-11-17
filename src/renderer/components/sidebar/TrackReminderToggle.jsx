import { DropdownMenuItem } from '@/renderer/components/ui/dropdown-menu';
import { Switch } from '@/renderer/components/ui/switch';
import useTrackReminder from '@/renderer/hooks/use-track-reminder';

export default function TrackReminderToggle() {
    const { enabled, setEnabled } = useTrackReminder();

    return (
        <DropdownMenuItem
            role="menuitemcheckbox"
            aria-checked={enabled === true}
            disabled={enabled === null}
            onSelect={(event) => {
                event.preventDefault();
                setEnabled(!enabled);
            }}
            className="items-start gap-3"
        >
            <span className="grid flex-1 gap-0.5">
                <span className="text-sm font-medium">Remind me to track time</span>
                <span className="max-w-60 text-xs text-muted-foreground">
                    A gentle nudge when you're working without a timer running.
                </span>
            </span>
            <Switch
                checked={enabled === true}
                disabled={enabled === null}
                tabIndex={-1}
                aria-hidden="true"
                className="pointer-events-none mt-0.5"
            />
        </DropdownMenuItem>
    );
}
