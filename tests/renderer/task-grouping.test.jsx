import { describe, expect, it } from 'vitest';
import { filterTasksForTree, groupTasksByProject } from '@/renderer/lib/task-grouping';

const TASKS = [
    { id: 501, title: 'Offline sync', project: { id: 7, name: 'Mobile App' } },
    { id: 502, title: 'Push notifications', project: { id: 7, name: 'Mobile App' } },
    { id: 503, title: 'Dark mode audit', project: { id: 9, name: 'Atlas Redesign' } }
];

describe('groupTasksByProject', () => {
    it('groups tasks under their project, keeping the backend order', () => {
        const projects = groupTasksByProject(TASKS);

        expect(projects.map((project) => project.name)).toEqual(['Mobile App', 'Atlas Redesign']);
        expect(projects[0].tasks.map((task) => task.id)).toEqual([501, 502]);
        expect(projects[1].tasks.map((task) => task.id)).toEqual([503]);
    });

    it('returns no group for no task', () => {
        expect(groupTasksByProject([])).toEqual([]);
    });

    it('leaves out tasks created from a calendar event (DTT-178)', () => {
        const projects = groupTasksByProject([
            ...TASKS,
            {
                id: 812,
                title: 'Daily standup',
                project: { id: 57, name: 'Google Calendar' },
                calendarEventId: '7kq0abc_20261106T123000Z'
            }
        ]);

        expect(projects.map((project) => project.name)).toEqual(['Mobile App', 'Atlas Redesign']);
    });
});

describe('filterTasksForTree', () => {
    it('keeps a task whose own title matches, regardless of its project name', () => {
        const matching = filterTasksForTree(TASKS, 'offline');

        expect(matching.map((task) => task.title)).toEqual(['Offline sync']);
    });

    it('keeps a jira task matched by its key', () => {
        const matching = filterTasksForTree(
            [
                ...TASKS,
                {
                    id: 504,
                    title: 'Login screen',
                    jiraKey: 'MOB-12',
                    project: { id: 9, name: 'Atlas Redesign' }
                }
            ],
            'mob-12'
        );

        expect(matching.map((task) => task.title)).toEqual(['Login screen']);
    });

    it('keeps every task of a project whose name matches, even ones whose own title does not', () => {
        const matching = filterTasksForTree(TASKS, 'mobile');

        expect(matching.map((task) => task.title)).toEqual(['Offline sync', 'Push notifications']);
    });

    it('keeps a task matched only by title even when its project name does not match', () => {
        const matching = filterTasksForTree(TASKS, 'dark mode');

        expect(matching.map((task) => task.title)).toEqual(['Dark mode audit']);
    });

    it('drops a task that matches neither its own title nor its project name', () => {
        expect(filterTasksForTree(TASKS, 'nothing matches this')).toEqual([]);
    });

    it('matches case-insensitively and ignores surrounding whitespace', () => {
        expect(filterTasksForTree(TASKS, '  MOBILE app  ')).toHaveLength(2);
    });

    it('returns the full list for a blank search', () => {
        expect(filterTasksForTree(TASKS, '   ')).toHaveLength(3);
    });
});
