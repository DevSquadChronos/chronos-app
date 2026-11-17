import { Notification } from 'electron';
import type { AlertNotificationPayload, OpenTaskInput } from '@/contracts/alerts';
import { hasSeenNotification, recordNotificationShown } from './dedup';

export interface AlertNotificationHandlers {
    onOpenTask: (input: OpenTaskInput) => void;
    onOpenChronos: (organizationSlug: string) => void;
}

let handlers: AlertNotificationHandlers | null = null;

export function configureAlertNotifications(next: AlertNotificationHandlers): void {
    handlers = next;
}

function routeAction(payload: AlertNotificationPayload): void {
    if (!handlers) return;

    if (payload.kind === 'idle_time') {
        handlers.onOpenChronos(payload.organizationSlug);

        return;
    }

    if (payload.taskId !== undefined) {
        handlers.onOpenTask({
            organizationSlug: payload.organizationSlug,
            taskId: payload.taskId
        });
    }
}

export function showAlertNotification(payload: AlertNotificationPayload): void {
    if (!Notification.isSupported()) {
        console.warn('[alerts] OS notifications unsupported; dropping', payload.kind);

        return;
    }

    if (hasSeenNotification(payload.id)) return;

    recordNotificationShown(payload.id);

    const notification = new Notification({ title: payload.title, body: payload.body });

    notification.on('click', () => routeAction(payload));
    notification.show();
}
export { showTimeboxNotification, type TimeboxNotificationHandlers } from './timebox';
export {
    closeTrackReminderNotification,
    showTrackReminderNotification,
    type TrackReminderNotificationHandlers
} from './track-reminder';
