export type TrackingErrorCode =
    | 'already_tracking'
    | 'not_tracking'
    | 'not_running'
    | 'not_paused'
    | 'session_expired'
    | 'unknown_error';

export interface TrackingError {
    code: TrackingErrorCode;
}
