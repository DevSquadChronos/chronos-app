export const en: Record<string, string> = {
    'tray.pause': 'Pause',
    'tray.resume': 'Resume',
    'tray.openChronos': 'Open Chronos',
    'tray.signOut': 'Sign out',
    'tray.quit': 'Quit',
    'tray.noActiveSession': 'No active session',
    'tray.moreCount': 'More… ({{count}})',
    'tray.unableToLoadTasks': 'Unable to load tasks',

    'confirm.cancel': 'Cancel',
    'confirm.ok': 'OK',
    'confirm.pauseSignOut.message': 'Pause tracking and sign out?',
    'confirm.pauseSignOut.detail':
        'The timer is running. Signing out pauses it first so the time tracked so far is saved.',
    'confirm.pauseSignOut.confirm': 'Pause tracking and sign out',
    'confirm.signOut.message': 'Sign out?',
    'confirm.signOut.detailPaused':
        'Your paused time entry is already saved. It will be waiting when you sign in again.',
    'confirm.signOut.detailSignedIn': "You'll need to sign in again to continue tracking time.",
    'confirm.signOut.confirm': 'Sign out',
    'confirm.offline.message': "You're offline",
    'confirm.offline.detail':
        'Reconnect to the internet before signing out so your tracked time can finish syncing.',
    'confirm.blocked.message': "Can't sign out yet",
    'confirm.blocked.detail_one':
        "{{count}} unsynced item couldn't be sent to the server. Check your connection and try again — signing out now would risk losing it.",
    'confirm.blocked.detail_other':
        "{{count}} unsynced items couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.",

    'timebox.warning.title': '10 minutes left',
    'timebox.warning.body': '{{task}} · {{limit}} timebox',
    'timebox.reached.title': 'Timebox reached',
    'timebox.reached.body': '{{task}} · {{limit}} · {{state}}',
    'timebox.paused': 'Timer paused',
    'timebox.running': 'Timer still running',
    'timebox.left': '{{duration}} left',
    'timebox.over': '{{duration}} over',

    'updates.ready.title': 'Update ready',
    'updates.ready.body': 'Chronos {{version}} is available. Install it from Settings → Updates.'
};
