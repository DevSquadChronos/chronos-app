import { describe, expect, it } from 'vitest';
import {
    filterProjectsByName,
    filterTasksByTitle,
    groupTasksByProject
} from '@/screens/task-grouping';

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
});

describe('filterProjectsByName', () => {
    const projects = groupTasksByProject(TASKS);

    it('keeps only the projects whose own name matches', () => {
        const matching = filterProjectsByName(projects, 'atlas');

        expect(matching.map((project) => project.name)).toEqual(['Atlas Redesign']);
    });

    it('drops a project whose name does not match, even when one of its tasks does', () => {
        expect(filterProjectsByName(projects, 'offline sync')).toEqual([]);
    });

    it('keeps every task of a matched project, so its full list stays available', () => {
        expect(filterProjectsByName(projects, 'mobile')[0].tasks).toHaveLength(2);
    });

    it('matches case-insensitively and ignores surrounding whitespace', () => {
        expect(filterProjectsByName(projects, '  MOBILE app  ')).toHaveLength(1);
    });

    it('returns the full list for a blank search', () => {
        expect(filterProjectsByName(projects, '   ')).toHaveLength(2);
    });
});

describe('filterTasksByTitle', () => {
    it('keeps only the tasks whose own title matches, across every project', () => {
        const matching = filterTasksByTitle(TASKS, 'o');

        expect(matching.map((task) => task.title)).toEqual([
            'Offline sync',
            'Push notifications',
            'Dark mode audit'
        ]);
    });

    it('drops a task whose title does not match, even when its project name does', () => {
        expect(filterTasksByTitle(TASKS, 'mobile')).toEqual([]);
    });

    it('matches case-insensitively and ignores surrounding whitespace', () => {
        expect(filterTasksByTitle(TASKS, '  DARK MODE  ')).toHaveLength(1);
    });

    it('returns the full list for a blank search', () => {
        expect(filterTasksByTitle(TASKS, '   ')).toHaveLength(3);
    });
});
