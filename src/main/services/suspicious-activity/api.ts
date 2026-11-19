import { HTTP_STATUS } from '@/main/constants/http-status';
import { api, organizationPath } from '@/main/services/api';
import type { BackendResult } from '@/main/types/global';
import { SUSPICIOUS_SEND_OUTCOME } from '@/main/types/suspicious-activity';
import type {
    QueuedSuspiciousOccurrence,
    SuspiciousSendOutcome
} from '@/main/types/suspicious-activity';

const OUTCOME_BY_STATUS: Record<number, SuspiciousSendOutcome> = {
    [HTTP_STATUS.UNAUTHORIZED]: SUSPICIOUS_SEND_OUTCOME.UNAUTHORIZED,
    [HTTP_STATUS.FORBIDDEN]: SUSPICIOUS_SEND_OUTCOME.FORBIDDEN,
    [HTTP_STATUS.NOT_FOUND]: SUSPICIOUS_SEND_OUTCOME.NOT_FOUND,
    [HTTP_STATUS.UNPROCESSABLE_ENTITY]: SUSPICIOUS_SEND_OUTCOME.INVALID
};

function toOutcome(result: BackendResult<unknown>): SuspiciousSendOutcome {
    if (result.kind === 'success') {
        return SUSPICIOUS_SEND_OUTCOME.ACCEPTED;
    }

    if (result.kind === 'network-error') {
        return SUSPICIOUS_SEND_OUTCOME.RETRYABLE;
    }

    return OUTCOME_BY_STATUS[result.status] ?? SUSPICIOUS_SEND_OUTCOME.RETRYABLE;
}

export async function postSuspiciousActivityEvent(
    token: string,
    occurrence: QueuedSuspiciousOccurrence
): Promise<SuspiciousSendOutcome> {
    const result = await api.post(
        organizationPath(occurrence.organizationSlug, '/suspicious-activity-events'),
        {
            token,
            body: {
                client_event_id: occurrence.id,
                pattern: occurrence.pattern,
                occurred_at: occurrence.occurredAt,
                details: occurrence.details
            }
        }
    );

    return toOutcome(result);
}
