export type TasksErrorCode = 'network_error' | 'session_expired' | 'forbidden' | 'unknown_error';

export interface TasksError {
    code: TasksErrorCode;
}
