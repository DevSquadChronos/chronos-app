import { Notification } from 'electron';

export interface TrackReminderNotificationHandlers {
    onStart: () => void;
    onSnooze: () => void;
    onOpen: () => void;
    onDismiss: () => void;
}

interface Current {
    notification: Notification;
    settled: boolean;
}

let current: Current | null = null;

export function closeTrackReminderNotification(): void {
    const previous = current;

    current = null;

    if (!previous) return;

    previous.settled = true;
    previous.notification.close();
}

export function showTrackReminderNotification(handlers: TrackReminderNotificationHandlers): void {
    if (!Notification.isSupported()) {
        console.warn('[track-reminder] OS notifications unsupported');

        return;
    }

    closeTrackReminderNotification();

    const notification = new Notification({
        title: 'Not tracking time?',
        body: "You're working, but no timer is running.",
        actions: [
            { type: 'button', text: 'Start tracking' },
            { type: 'button', text: 'Snooze' }
        ]
    });
    const entry: Current = { notification, settled: false };

    const settle = (outcome: (() => void) | null): void => {
        if (entry.settled) return;

        entry.settled = true;

        if (current === entry) current = null;

        outcome?.();
    };

    notification.on('action', (details) => {
        const index = details.actionIndex;

        if (index === 0) settle(handlers.onStart);
        else if (index === 1) settle(handlers.onSnooze);
    });
    notification.on('click', () => settle(handlers.onOpen));
    notification.on('close', (details) => {
        const reason = details?.reason;

        if (reason === 'timedOut' || reason === 'applicationHidden') return;

        settle(handlers.onDismiss);
    });
    notification.on('failed', (_event, error) => {
        console.warn('[track-reminder] notification failed', error);
        settle(null);
    });
    current = entry;
    notification.show();
}
