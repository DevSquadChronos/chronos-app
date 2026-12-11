import { z } from 'zod';
import type { TimerCommand } from '@/main/types/timer-commands';

const timerCommandSchema = z
    .object({
        id: z.number().int().positive(),
        action: z.enum(['start', 'pause']),
        taskId: z.number().int().positive().nullable(),
        organization: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-z0-9][a-z0-9-]*$/),
        expiresAt: z.iso.datetime({ offset: true })
    })
    .refine((value) => (value.action === 'start') === (value.taskId !== null), {
        message: 'start needs a task and pause has none'
    });

export function parseTimerCommand(payload: unknown): TimerCommand | null {
    const result = timerCommandSchema.safeParse(payload);

    if (!result.success) {
        return null;
    }

    const { id, action, taskId, organization, expiresAt } = result.data;

    return { id, action, taskId, organizationSlug: organization, expiresAt: Date.parse(expiresAt) };
}
