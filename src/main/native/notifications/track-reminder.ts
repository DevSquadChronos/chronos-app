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

    notification.on('action', (_event, index) => {
        settle(index === 0 ? handlers.onStart : index === 1 ? handlers.onSnooze : null);
    });
    notification.on('click', () => settle(handlers.onOpen));
    notification.on('close', (event) => {
        const reason = (event as { reason?: string } | undefined)?.reason;

        settle(reason === 'timedOut' ? null : handlers.onDismiss);
    });
    current = entry;
    notification.show();
}
