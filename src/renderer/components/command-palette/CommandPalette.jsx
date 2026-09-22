import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandShortcut
} from '@/components/ui/command';

export default function CommandPalette({ open, onOpenChange, actions }) {
    return (
        <CommandDialog open={open} onOpenChange={onOpenChange}>
            <CommandInput placeholder="Search actions..." />
            <CommandList>
                <CommandEmpty>No matching action.</CommandEmpty>
                <CommandGroup>
                    {actions.map((action) => (
                        <CommandItem
                            key={action.id}
                            value={action.id}
                            disabled={action.disabled}
                            onSelect={() => {
                                if (action.disabled) return;

                                onOpenChange(false);
                                action.onRun();
                            }}
                        >
                            {action.label}
                            {action.shortcutHint && (
                                <CommandShortcut>{action.shortcutHint}</CommandShortcut>
                            )}
                        </CommandItem>
                    ))}
                </CommandGroup>
            </CommandList>
        </CommandDialog>
    );
}
