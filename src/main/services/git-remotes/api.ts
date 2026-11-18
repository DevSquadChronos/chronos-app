import { HTTP_STATUS } from '@/main/constants/http-status';
import { api, organizationPath } from '@/main/services/api';
import { GIT_REMOTE_ACTION } from '@/main/types/git-remotes';
import type { QueuedGitRemoteEvent } from '@/main/types/git-remotes';
import type { BackendResult } from '@/main/types/global';

export const GIT_REMOTE_SEND_OUTCOME = {
    ACCEPTED: 'accepted',
    UNAUTHORIZED: 'unauthorized',
    FORBIDDEN: 'forbidden',
    NOT_FOUND: 'not-found',
    INVALID: 'invalid',
    RETRYABLE: 'retryable'
} as const;

export type GitRemoteSendOutcome =
    (typeof GIT_REMOTE_SEND_OUTCOME)[keyof typeof GIT_REMOTE_SEND_OUTCOME];

const OUTCOME_BY_STATUS: Record<number, GitRemoteSendOutcome> = {
    [HTTP_STATUS.UNAUTHORIZED]: GIT_REMOTE_SEND_OUTCOME.UNAUTHORIZED,
    [HTTP_STATUS.FORBIDDEN]: GIT_REMOTE_SEND_OUTCOME.FORBIDDEN,
    [HTTP_STATUS.NOT_FOUND]: GIT_REMOTE_SEND_OUTCOME.NOT_FOUND,
    [HTTP_STATUS.UNPROCESSABLE_ENTITY]: GIT_REMOTE_SEND_OUTCOME.INVALID
};

function toOutcome(result: BackendResult<unknown>): GitRemoteSendOutcome {
    if (result.kind === 'success') {
        return GIT_REMOTE_SEND_OUTCOME.ACCEPTED;
    }

    if (result.kind === 'network-error') {
        return GIT_REMOTE_SEND_OUTCOME.RETRYABLE;
    }

    return OUTCOME_BY_STATUS[result.status] ?? GIT_REMOTE_SEND_OUTCOME.RETRYABLE;
}

function eventBody(event: QueuedGitRemoteEvent): Record<string, unknown> {
    const body: Record<string, unknown> = {
        client_event_id: event.id,
        action: event.action,
        repository_path: event.repositoryPath,
        remote_name: event.remoteName,
        url: event.url,
        occurred_at: event.occurredAt
    };

    if (event.action === GIT_REMOTE_ACTION.CHANGED) {
        body.previous_url = event.previousUrl;
    }

    return body;
}

export async function postGitRemoteEvent(
    token: string,
    event: QueuedGitRemoteEvent
): Promise<GitRemoteSendOutcome> {
    const result = await api.post(organizationPath(event.organizationSlug, '/git-remote-events'), {
        token,
        body: eventBody(event)
    });

    return toOutcome(result);
}
