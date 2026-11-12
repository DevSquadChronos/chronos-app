import { Notification } from 'electron';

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
        title: 'Update ready',
        body: `Chronos ${version} is available. Install it from Settings → Updates.`
    });

    notification.on('click', handlers.onOpen);
    notification.show();
}
