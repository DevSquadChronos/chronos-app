export type Outcome<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type BackendResult<T> =
    | { kind: 'success'; data: T }
    | { kind: 'http-error'; status: number; data?: unknown }
    | { kind: 'network-error'; timedOut?: boolean };
