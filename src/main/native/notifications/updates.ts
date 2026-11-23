import { Notification } from 'electron';
import { t } from '@/main/i18n';

export interface UpdateNotificationHandlers {
    onOpen: () => void;
}

export function showUpdateReadyNotification(
    version: string,
    handlers: UpdateNotificationHandlers
): void {
    if (!Notification.isSupported()) {
        console.warn('[updates] OS notifications unsupported; dropping update-ready', version);

        return;
    }

    const notification = new Notification({
        title: t('updates.ready.title'),
        body: t('updates.ready.body', { version })
    });

    notification.on('click', handlers.onOpen);
    notification.show();
}
