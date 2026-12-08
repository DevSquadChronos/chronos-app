export const KEYBOARD_SHORTCUTS = [
    { id: 'focus-search', keys: ['/'], when: 'always', description: 'Focus search' },
    {
        id: 'move-selection',
        keys: ['↑', '↓'],
        when: 'always',
        description: 'Move selection between tasks'
    },
    {
        id: 'start-tracking',
        keys: ['Enter'],
        when: 'task-highlighted',
        description: 'Start selected task'
    },
    {
        id: 'toggle-tracking',
        keys: ['Space'],
        when: 'tracking',
        description: 'Play/pause current task'
    },
    {
        id: 'edit-time',
        keys: ['e'],
        when: 'task-highlighted',
        description: 'Edit time (go to web app)'
    },
    {
        id: 'create-task',
        keys: ['c'],
        when: 'always',
        description: 'Create new task (go to web app)'
    },
    {
        id: 'command-palette',
        keys: ['⌘/Ctrl', 'k'],
        when: 'always',
        description: 'Open command palette'
    },
    {
        id: 'toggle-sidebar',
        keys: ['⌘/Ctrl', '['],
        when: 'always',
        description: 'Collapse/expand sidebar'
    },
    { id: 'open-profile-menu', keys: ['p'], when: 'always', description: 'Open profile menu' },
    { id: 'show-shortcuts', keys: ['?'], when: 'always', description: 'Show shortcuts overlay' }
];
