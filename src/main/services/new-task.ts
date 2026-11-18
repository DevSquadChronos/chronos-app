import { z } from 'zod';
import { TASK_CREATE_ERROR_CODE, TASKS_ERROR_CODE } from '@/contracts/organizations';
import type {
    NewTaskDraft,
    ProjectSummary,
    TaskCreateError,
    TaskCreateFieldErrors,
    TasksError,
    WorkspaceTask
} from '@/contracts/organizations';
import { HTTP_STATUS } from '@/main/constants/http-status';
import type { Outcome } from '@/main/types/global';
import { api, organizationPath, toOutcome } from './api';
import { httpErrorCode, workspaceTaskSchema } from './workspace';

const MAX_FIELD_MESSAGE_LENGTH = 300;

const projectSchema = z.object({ id: z.number().int().positive(), name: z.string().min(1) });

const projectsEnvelopeSchema = z.object({ projects: z.unknown() }).catch({ projects: [] });

const createdTaskEnvelopeSchema = z.object({ task: workspaceTaskSchema });

const validationErrorsSchema = z
    .object({ errors: z.record(z.string(), z.array(z.unknown())) })
    .catch({ errors: {} });

const FIELD_KEYS: Record<string, keyof TaskCreateFieldErrors> = {
    title: 'title',
    project_id: 'projectId',
    description: 'description'
};

function toProjects(data: unknown): ProjectSummary[] {
    const { projects } = projectsEnvelopeSchema.parse(data);

    if (!Array.isArray(projects)) {
        return [];
    }

    return projects.flatMap((entry) => {
        const parsed = projectSchema.safeParse(entry);

        return parsed.success ? [parsed.data] : [];
    });
}

function toFieldErrors(data: unknown): TaskCreateFieldErrors {
    const { errors } = validationErrorsSchema.parse(data);
    const fields: TaskCreateFieldErrors = {};

    for (const [key, field] of Object.entries(FIELD_KEYS)) {
        const message = errors[key]?.[0];

        if (typeof message === 'string') {
            fields[field] = message.slice(0, MAX_FIELD_MESSAGE_LENGTH);
        }
    }

    return fields;
}

export async function listCreatableProjects(
    token: string,
    organizationSlug: string
): Promise<Outcome<ProjectSummary[], TasksError>> {
    const result = await api.get<unknown>(organizationPath(organizationSlug, '/projects'), {
        token
    });

    return toOutcome(result, {
        value: toProjects,
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}

export async function createPinnedTask(
    token: string,
    organizationSlug: string,
    draft: NewTaskDraft
): Promise<Outcome<WorkspaceTask, TaskCreateError>> {
    const result = await api.post<unknown>(organizationPath(organizationSlug, '/tasks'), {
        token,
        body: {
            title: draft.title,
            project_id: draft.projectId,
            ...(draft.description ? { description: draft.description } : {})
        }
    });

    if (result.kind === 'network-error') {
        return { ok: false, error: { code: TASK_CREATE_ERROR_CODE.NETWORK_ERROR } };
    }

    if (result.kind === 'http-error') {
        if (result.status === HTTP_STATUS.UNPROCESSABLE_ENTITY) {
            return {
                ok: false,
                error: {
                    code: TASK_CREATE_ERROR_CODE.VALIDATION_FAILED,
                    fields: toFieldErrors(result.data)
                }
            };
        }

        return { ok: false, error: { code: httpErrorCode(result.status) } };
    }

    const parsed = createdTaskEnvelopeSchema.safeParse(result.data);

    return parsed.success
        ? { ok: true, value: parsed.data.task }
        : { ok: false, error: { code: TASK_CREATE_ERROR_CODE.UNKNOWN_ERROR } };
}
