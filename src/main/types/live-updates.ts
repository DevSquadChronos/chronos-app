import type { AlertNotificationPayload } from '@/contracts/alerts';

export interface LiveUpdatesHandlers {
    onChanged: (organizationSlug: string | null) => void;
    onAlertNotification: (payload: AlertNotificationPayload) => void;
    onSessionInvalid: () => void;
}
