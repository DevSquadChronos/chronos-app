export function orderTodayTasks(pinnedTasks, order) {
    const byId = new Map(pinnedTasks.map((task) => [task.id, task]));
    const ordered = [];

    for (const taskId of order) {
        const task = byId.get(taskId);

        if (!task) {
            continue;
        }

        ordered.push(task);
        byId.delete(taskId);
    }

    return [...ordered, ...pinnedTasks.filter((task) => byId.has(task.id))];
}

export function removeFromOrder(order, taskId) {
    return order.filter((id) => id !== taskId);
}

export function insertInOrder(order, taskId, targetId, position) {
    const next = removeFromOrder(order, taskId);
    const targetIndex = next.indexOf(targetId);

    if (targetIndex === -1) {
        return [...next, taskId];
    }

    next.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, taskId);

    return next;
}
