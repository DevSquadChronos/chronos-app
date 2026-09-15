function contains(text, term) {
    return text.toLowerCase().includes(term);
}

export function groupTasksByProject(tasks) {
    const groups = [];
    const byProjectId = new Map();

    for (const task of tasks) {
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

export function filterProjectsByName(projects, search) {
    const term = search.trim().toLowerCase();

    if (!term) return projects;

    return projects.filter((project) => contains(project.name, term));
}

export function filterTasksByTitle(tasks, search) {
    const term = search.trim().toLowerCase();

    if (!term) return tasks;

    return tasks.filter((task) => contains(task.title, term));
}
