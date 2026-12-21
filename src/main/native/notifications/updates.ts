import { Notification } from 'electron';
import { t } from '@/main/i18n';

export interface UpdateNotificationHandlers {
    onOpen: () => void;
}

function show(title: string, body: string, onOpen: () => void, kind: string): void {
    if (!Notification.isSupported()) {
        console.warn(`[updates] OS notifications unsupported; dropping ${kind}`);

        return;
    }

    const notification = new Notification({ title, body });

    notification.on('click', onOpen);
    notification.show();
}

export function showUpdateReadyNotification(
    version: string,
    handlers: UpdateNotificationHandlers
): void {
    show(
        t('Update ready'),
        t('Chronos {{version}} is available. Install it from Settings → Updates.', { version }),
        handlers.onOpen,
        `update-ready ${version}`
    );
}

export function showUpdateRequiredNotification(handlers: UpdateNotificationHandlers): void {
    show(
        t('Update required'),
        t('This version of Chronos is no longer supported. Update it to keep sending your time.'),
        handlers.onOpen,
        'update-required'
    );
}
