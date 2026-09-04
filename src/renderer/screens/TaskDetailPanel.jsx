export default function TaskDetailPanel({ task = null }) {
    if (!task) {
        return (
            <section className="flex-1 overflow-auto p-4">
                <p className="text-sm text-muted-foreground">No task selected</p>
            </section>
        );
    }

    return (
        <section className="flex-1 overflow-auto p-4">
            <div className="flex items-center justify-between">
                <span className="truncate text-sm font-medium text-card-foreground">
                    {task.title}
                </span>

                <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                    {task.project.name}
                </span>
            </div>
        </section>
    );
}
