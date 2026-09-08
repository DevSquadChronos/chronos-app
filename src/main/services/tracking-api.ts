import type { Outcome } from '../types/global';
import type { TrackingSession } from '../types/models';
import type { TrackingError } from '../constants/tracking-error';
import { HTTP_STATUS } from '../constants/http-status';
import { backendFetch } from './auth';

export async function upsertTrackingSession(
    token: string,
    session: TrackingSession
): Promise<Outcome<void, TrackingError>> {
    const path = `/api/organizations/${encodeURIComponent(session.organizationSlug)}/tracking/sessions`;

    const result = await backendFetch<unknown>(path, {
        method: 'POST',
        token,
        body: {
            client_session_id: session.clientSessionId,
            task_id: session.taskId,
            started_at: session.startedAt,
            ended_at: session.endedAt,
            status: session.status,
            periods: session.periods.map((period) => ({
                started_at: period.startedAt,
                ended_at: period.endedAt
            }))
        }
    });

    switch (result.kind) {
        case 'success':
            return { ok: true, value: undefined };
        case 'network-error':
            return { ok: false, error: { code: 'unknown_error' } };
        case 'http-error':
            return {
                ok: false,
                error: {
                    code:
                        result.status === HTTP_STATUS.UNAUTHORIZED
                            ? 'session_expired'
                            : 'unknown_error'
                }
            };
    }
}
