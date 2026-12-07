import { z } from 'zod';
import type { TasksError } from '@/contracts/organizations';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { HTTP_STATUS } from '@/main/constants/http-status';
import { TIMER_COMMAND_REQUEST_TIMEOUT_MS } from '@/main/constants/timer-commands';
import { api, organizationPath, toOutcome } from '@/main/services/api';
import { httpErrorCode } from '@/main/services/workspace';
import type { BackendResult, Outcome } from '@/main/types/global';
import type {
    TimerCommand,
    TimerCommandClaim,
    TimerCommandOutcome
} from '@/main/types/timer-commands';
import { parseTimerCommand } from './parse';

const pendingEnvelopeSchema = z.object({ commands: z.array(z.record(z.string(), z.unknown())) });

const claimEnvelopeSchema = z.object({ command: z.record(z.string(), z.unknown()) });

function retryable(result: BackendResult<unknown>): BackendResult<unknown> {
    const failedOnServer =
        result.kind === 'http-error' &&
        (result.status >= 500 || result.status === HTTP_STATUS.TOO_MANY_REQUESTS);

    return failedOnServer ? { kind: 'network-error' } : result;
}

function toTimerCommand(
    command: Record<string, unknown>,
    organizationSlug: string
): TimerCommand | null {
    return parseTimerCommand({
        id: command.id,
        action: command.action,
        taskId: command.task_id,
        organization: organizationSlug,
        expiresAt: command.expires_at
    });
}

function commandPath(organizationSlug: string, suffix = ''): string {
    return organizationPath(organizationSlug, `/tracking/commands${suffix}`);
}

export async function listPendingTimerCommands(
    token: string,
    organizationSlug: string
): Promise<Outcome<TimerCommand[], TasksError>> {
    const result = await api.get<unknown>(commandPath(organizationSlug), {
        token,
        timeoutMs: TIMER_COMMAND_REQUEST_TIMEOUT_MS
    });

    return toOutcome(result, {
        value: (data) => {
            const parsed = pendingEnvelopeSchema.safeParse(data);

            if (!parsed.success) {
                return [];
            }

            return parsed.data.commands.flatMap((command) => {
                const parsedCommand = toTimerCommand(command, organizationSlug);

                return parsedCommand ? [parsedCommand] : [];
            });
        },
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}

export async function claimTimerCommand(
    token: string,
    organizationSlug: string,
    commandId: number
): Promise<Outcome<TimerCommandClaim, TasksError>> {
    const result = await api.post<unknown>(commandPath(organizationSlug, `/${commandId}/claim`), {
        token,
        timeoutMs: TIMER_COMMAND_REQUEST_TIMEOUT_MS
    });

    if (result.kind === 'http-error' && result.status === HTTP_STATUS.CONFLICT) {
        return { ok: true, value: { kind: 'taken' } };
    }

    return toOutcome(retryable(result), {
        value: (data): TimerCommandClaim => {
            const parsed = claimEnvelopeSchema.safeParse(data);

            return {
                kind: 'claimed',
                command: parsed.success
                    ? toTimerCommand(parsed.data.command, organizationSlug)
                    : null
            };
        },
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}

export async function completeTimerCommand(
    token: string,
    organizationSlug: string,
    commandId: number,
    outcome: TimerCommandOutcome
): Promise<Outcome<'saved' | 'already closed', TasksError>> {
    const result = await api.post<unknown>(
        commandPath(organizationSlug, `/${commandId}/complete`),
        { token, body: { outcome }, timeoutMs: TIMER_COMMAND_REQUEST_TIMEOUT_MS }
    );

    if (result.kind === 'http-error' && result.status === HTTP_STATUS.CONFLICT) {
        return { ok: true, value: 'already closed' };
    }

    return toOutcome(retryable(result), {
        value: (): 'saved' => 'saved',
        networkError: TASKS_ERROR_CODE.NETWORK_ERROR,
        httpError: httpErrorCode
    });
}
