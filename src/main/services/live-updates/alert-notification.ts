import { z } from 'zod';
import type { AlertNotificationPayload } from '@/contracts/alerts';

const organizationSlugSchema = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/);

const alertNotificationSchema = z
    .object({
        id: z.string().min(1).max(128),
        kind: z.enum(['hours_on_task', 'task_estimate', 'idle_time']),
        title: z.string().min(1).max(256),
        body: z.string().min(1).max(1024),
        organizationSlug: organizationSlugSchema,
        taskId: z.number().int().positive().optional()
    })
    .strict()
    .superRefine((value, ctx) => {
        const needsTask = value.kind !== 'idle_time';

        if (needsTask && value.taskId === undefined) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'taskId required for task alerts'
            });
        }

        if (!needsTask && value.taskId !== undefined) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'taskId not allowed for idle alerts'
            });
        }
    });

export function parseAlertNotification(payload: unknown): AlertNotificationPayload | null {
    const result = alertNotificationSchema.safeParse(payload);

    return result.success ? result.data : null;
}
