export const KEYBOARD_SHORTCUTS = [
    { id: 'focus-search', keys: ['/'], description: 'Focus search', when: 'always' },
    {
        id: 'move-selection',
        keys: ['↑', '↓'],
        description: 'Move selection between tasks',
        when: 'always'
    },
    {
        id: 'start-tracking',
        keys: ['Enter'],
        description: 'Start selected task',
        when: 'task-highlighted'
    },
    {
        id: 'toggle-tracking',
        keys: ['Space'],
        description: 'Play/pause current task',
        when: 'tracking'
    },
    {
        id: 'edit-time',
        keys: ['e'],
        description: 'Edit time (go to web app)',
        when: 'task-highlighted'
    },
    {
        id: 'create-task',
        keys: ['c'],
        description: 'Create new task (go to web app)',
        when: 'always'
    },
    {
        id: 'command-palette',
        keys: ['⌘/Ctrl', 'k'],
        description: 'Open command palette',
        when: 'always'
    },
    {
        id: 'toggle-sidebar',
        keys: ['⌘/Ctrl', '['],
        description: 'Collapse/expand sidebar',
        when: 'always'
    },
    {
        id: 'open-profile-menu',
        keys: ['p'],
        description: 'Open profile menu',
        when: 'always'
    },
    { id: 'show-shortcuts', keys: ['?'], description: 'Show shortcuts overlay', when: 'always' }
];
