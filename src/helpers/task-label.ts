export function taskLabel(task: { title: string; jiraKey: string | null }): string {
    return task.jiraKey ? `${task.jiraKey} · ${task.title}` : task.title;
}
