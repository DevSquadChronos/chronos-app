import { Notification } from 'electron';
import type { TimeboxAlert } from '@/contracts/timebox';
import { timeboxAlertText } from '@/helpers/timebox';
import { t } from '@/main/i18n';

export interface TimeboxNotificationHandlers {
    onPause: (taskId: number) => void;
    onResume: (taskId: number) => void;
    onOpen: () => void;
}

const visible = new Set<Notification>();

export function showTimeboxNotification(
    alert: TimeboxAlert,
    handlers: TimeboxNotificationHandlers
): void {
    if (!Notification.isSupported()) {
        console.warn('[timebox] OS notifications unsupported; dropping', alert.kind);

        return;
    }

    const { title, body } = timeboxAlertText(alert, t);
    const notification = new Notification({
        title,
        body,
        actions: [{ type: 'button', text: t(alert.paused ? 'tray.resume' : 'tray.pause') }]
    });

    notification.on('action', () => {
        if (alert.paused) {
            handlers.onResume(alert.taskId);
        } else {
            handlers.onPause(alert.taskId);
        }
    });
    notification.on('click', handlers.onOpen);
    notification.on('close', () => visible.delete(notification));
    visible.add(notification);
    notification.show();
}
