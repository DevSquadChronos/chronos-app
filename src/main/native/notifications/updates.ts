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
        title: t('Update ready'),
        body: t('Chronos {{version}} is available. Install it from Settings → Updates.', {
            version
        })
    });

    notification.on('click', handlers.onOpen);
    notification.show();
}

export function showUpdateRequiredNotification(handlers: UpdateNotificationHandlers): void {
    if (!Notification.isSupported()) {
        console.warn('[updates] OS notifications unsupported; dropping update-required');

        return;
    }

    const notification = new Notification({
        title: t('Update required'),
        body: t(
            'This version of Chronos is no longer supported. Update it to keep sending your time.'
        )
    });

    notification.on('click', handlers.onOpen);
    notification.show();
}
