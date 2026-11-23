export const KEYBOARD_SHORTCUTS = [
    { id: 'focus-search', keys: ['/'], when: 'always' },
    { id: 'move-selection', keys: ['↑', '↓'], when: 'always' },
    { id: 'start-tracking', keys: ['Enter'], when: 'task-highlighted' },
    { id: 'toggle-tracking', keys: ['Space'], when: 'tracking' },
    { id: 'edit-time', keys: ['e'], when: 'task-highlighted' },
    { id: 'create-task', keys: ['c'], when: 'always' },
    { id: 'command-palette', keys: ['⌘/Ctrl', 'k'], when: 'always' },
    { id: 'toggle-sidebar', keys: ['⌘/Ctrl', '['], when: 'always' },
    { id: 'open-profile-menu', keys: ['p'], when: 'always' },
    { id: 'show-shortcuts', keys: ['?'], when: 'always' }
];
