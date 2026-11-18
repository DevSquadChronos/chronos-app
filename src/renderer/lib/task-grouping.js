function contains(text, term) {
    return text.toLowerCase().includes(term);
}

export function groupTasksByProject(tasks) {
    const groups = [];
    const byProjectId = new Map();

    for (const task of tasks) {
        if (task.calendarEventId) {
            continue;
        }

        let group = byProjectId.get(task.project.id);

        if (!group) {
            group = { id: task.project.id, name: task.project.name, tasks: [] };
            byProjectId.set(group.id, group);
            groups.push(group);
        }

        group.tasks.push(task);
    }

    return groups;
}

export function getRecentlyTimedTasks(tasks, max = 5) {
    return tasks
        .filter((task) => task.lastTrackedAt)
        .sort((a, b) => b.lastTrackedAt.localeCompare(a.lastTrackedAt))
        .slice(0, max);
}

export function filterTasksForTree(tasks, search) {
    const term = search.trim().toLowerCase();

    if (!term) {
        return tasks;
    }

    return tasks.filter(
        (task) =>
            contains(task.title, term) ||
            contains(task.jiraKey ?? '', term) ||
            contains(task.project.name, term)
    );
}
