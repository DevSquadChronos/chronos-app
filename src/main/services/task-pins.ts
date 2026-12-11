import { z } from 'zod';
import { TASK_PIN_ERROR_CODE } from '@/contracts/organizations';
import type { TaskPinError, TaskPinErrorCode } from '@/contracts/organizations';
import { HTTP_STATUS } from '@/main/constants/http-status';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';

export interface TaskPinState {
    taskId: number;
    pinnedToday: boolean;
}

const taskPinSchema = z
    .object({ task_id: z.number().int().positive(), pinned_today: z.boolean() })
    .transform(({ task_id: taskId, pinned_today: pinnedToday }) => ({ taskId, pinnedToday }));

function pinErrorCode(status: number): TaskPinErrorCode {
    if (status === HTTP_STATUS.UNAUTHORIZED) {
        return TASK_PIN_ERROR_CODE.SESSION_EXPIRED;
    }

    if (status === HTTP_STATUS.FORBIDDEN) {
        return TASK_PIN_ERROR_CODE.FORBIDDEN;
    }

    if (status === HTTP_STATUS.NOT_FOUND) {
        return TASK_PIN_ERROR_CODE.NOT_FOUND;
    }

    return TASK_PIN_ERROR_CODE.UNKNOWN_ERROR;
}

export async function setTaskPinned(
    token: string,
    organizationSlug: string,
    taskId: number,
    pinned: boolean
): Promise<Outcome<TaskPinState, TaskPinError>> {
    const path = organizationPath(organizationSlug, `/tasks/${taskId}/pin`);
    const result = pinned
        ? await api.put<unknown>(path, { token })
        : await api.delete<unknown>(path, { token });

    const outcome = toOutcome(result, {
        value: (data) => taskPinSchema.safeParse(data),
        networkError: TASK_PIN_ERROR_CODE.NETWORK_ERROR,
        httpError: pinErrorCode
    });

    if (!outcome.ok) {
        return outcome;
    }

    if (!outcome.value.success) {
        return { ok: false, error: { code: TASK_PIN_ERROR_CODE.UNKNOWN_ERROR } };
    }

    return { ok: true, value: outcome.value.data };
}
