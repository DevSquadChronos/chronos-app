export type AlertNotificationKind =
    'hours_on_task' | 'task_estimate' | 'idle_time' | 'suspicious_command';

export interface AlertNotificationPayload {
    id: string;
    kind: AlertNotificationKind;
    title: string;
    body: string;
    organizationSlug: string;
    taskId?: number;
}

export interface OpenTaskInput {
    organizationSlug: string;
    taskId: number;
}
