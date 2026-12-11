import { z } from 'zod';
import { TIMEBOX_ERROR_CODE } from '@/contracts/timebox';
import type {
    Timebox,
    TimeboxAlertKind,
    TimeboxDraft,
    TimeboxError,
    TimeboxErrorCode,
    TimeboxField,
    TimeboxFieldErrors
} from '@/contracts/timebox';
import { HTTP_STATUS } from '@/main/constants/http-status';
import type { Outcome } from '@/main/types/global';
import type { TimeboxReportOutcome } from '@/main/types/timebox';
import { api, organizationPath } from '../api';
import { timeboxSchema } from '../workspace';

const MAX_FIELD_MESSAGE_LENGTH = 300;

const timeboxEnvelopeSchema = z.object({ timebox: timeboxSchema });

const validationErrorsSchema = z
    .object({ errors: z.record(z.string(), z.array(z.unknown())) })
    .catch({ errors: {} });

const FIELD_KEYS: Record<string, TimeboxField> = {
    limit_seconds: 'limitSeconds',
    counts: 'counts',
    on_limit: 'onLimit',
    warn_before_limit: 'warnBeforeLimit',
    task_id: 'taskId'
};

function timeboxPath(organizationSlug: string, taskId: number, suffix = ''): string {
    return organizationPath(organizationSlug, `/tasks/${taskId}/timebox${suffix}`);
}

function timeboxErrorCode(status: number): TimeboxErrorCode {
    if (status === HTTP_STATUS.UNAUTHORIZED) {
        return TIMEBOX_ERROR_CODE.SESSION_EXPIRED;
    }

    if (status === HTTP_STATUS.FORBIDDEN) {
        return TIMEBOX_ERROR_CODE.FORBIDDEN;
    }

    if (status === HTTP_STATUS.NOT_FOUND) {
        return TIMEBOX_ERROR_CODE.NOT_FOUND;
    }

    return TIMEBOX_ERROR_CODE.UNKNOWN_ERROR;
}

function toFieldErrors(data: unknown): TimeboxFieldErrors {
    const { errors } = validationErrorsSchema.parse(data);
    const fields: TimeboxFieldErrors = {};

    for (const [key, field] of Object.entries(FIELD_KEYS)) {
        const message = errors[key]?.[0];

        if (typeof message === 'string') {
            fields[field] = message.slice(0, MAX_FIELD_MESSAGE_LENGTH);
        }
    }

    return fields;
}

async function saveTimebox(
    method: 'post' | 'patch',
    token: string,
    organizationSlug: string,
    taskId: number,
    draft: TimeboxDraft
): Promise<Outcome<Timebox, TimeboxError>> {
    const result = await api[method]<unknown>(timeboxPath(organizationSlug, taskId), {
        token,
        body: {
            limit_seconds: draft.limitSeconds,
            counts: draft.counts,
            on_limit: draft.onLimit,
            warn_before_limit: draft.warnBeforeLimit
        }
    });

    if (result.kind === 'network-error') {
        return { ok: false, error: { code: TIMEBOX_ERROR_CODE.NETWORK_ERROR } };
    }

    if (result.kind === 'http-error') {
        if (result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY) {
            return {
                ok: false,
                error: {
                    code: TIMEBOX_ERROR_CODE.VALIDATION_FAILED,
                    fields: toFieldErrors(result.data)
                }
            };
        }

        return { ok: false, error: { code: timeboxErrorCode(result.status) } };
    }

    const parsed = timeboxEnvelopeSchema.safeParse(result.data);

    return parsed.success
        ? { ok: true, value: parsed.data.timebox }
        : { ok: false, error: { code: TIMEBOX_ERROR_CODE.UNKNOWN_ERROR } };
}

export function createTimebox(
    token: string,
    organizationSlug: string,
    taskId: number,
    draft: TimeboxDraft
): Promise<Outcome<Timebox, TimeboxError>> {
    return saveTimebox('post', token, organizationSlug, taskId, draft);
}

export function updateTimebox(
    token: string,
    organizationSlug: string,
    taskId: number,
    draft: TimeboxDraft
): Promise<Outcome<Timebox, TimeboxError>> {
    return saveTimebox('patch', token, organizationSlug, taskId, draft);
}

export async function removeTimebox(
    token: string,
    organizationSlug: string,
    taskId: number
): Promise<Outcome<number, TimeboxError>> {
    const result = await api.delete<unknown>(timeboxPath(organizationSlug, taskId), { token });

    if (result.kind === 'success') {
        return { ok: true, value: taskId };
    }

    if (result.kind === 'network-error') {
        return { ok: false, error: { code: TIMEBOX_ERROR_CODE.NETWORK_ERROR } };
    }

    if (result.status === HTTP_STATUS.NOT_FOUND) {
        return { ok: true, value: taskId };
    }

    return { ok: false, error: { code: timeboxErrorCode(result.status) } };
}

export async function recordTimeboxShown(
    token: string,
    organizationSlug: string,
    taskId: number,
    kind: TimeboxAlertKind
): Promise<TimeboxReportOutcome> {
    const result = await api.post<unknown>(
        timeboxPath(organizationSlug, taskId, '/notifications'),
        { token, body: { kind } }
    );

    if (result.kind === 'success') {
        return 'reported';
    }

    if (result.kind === 'network-error') {
        return 'retry';
    }

    if (result.status === HTTP_STATUS.UNAUTHORIZED) {
        return 'session_expired';
    }

    if (
        result.status === HTTP_STATUS.FORBIDDEN ||
        result.status === HTTP_STATUS.NOT_FOUND ||
        result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY
    ) {
        return 'gone';
    }

    return 'retry';
}
