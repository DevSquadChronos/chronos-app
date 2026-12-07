import type { AlertNotificationPayload } from '@/contracts/alerts';
import type { TimerCommand } from './timer-commands';

export interface LiveUpdatesHandlers {
    onChanged: (organizationSlug: string | null) => void;
    onAlertNotification: (payload: AlertNotificationPayload) => void;
    onSessionInvalid: () => void;
    onTimerCommand: (command: TimerCommand) => void;
    onSubscribed: () => void;
}
