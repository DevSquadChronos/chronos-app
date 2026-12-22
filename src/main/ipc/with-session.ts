import type { BrowserWindow } from 'electron';
import type { BaseError } from '@/contracts/errors';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksError } from '@/contracts/organizations';
import { stopLiveConnection } from '@/main/services/live-updates';
import { clearSession, readSession } from '@/main/services/storage';
import type { Outcome } from '@/main/types/global';
import { emitSessionInvalidated } from './auth-events';

export function isCurrentToken(token: string): boolean {
    const stored = readSession();

    return !stored || stored.token === token;
}

export async function withSession<T, E extends BaseError<string> = TasksError>(
    getWindow: () => BrowserWindow | null,
    read: (token: string) => Promise<Outcome<T, E>>
): Promise<Outcome<T, E | TasksError>> {
    const session = readSession();

    if (!session) {
        return { ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } };
    }

    const result = await read(session.token);

    if (
        !result.ok &&
        result.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED &&
        isCurrentToken(session.token)
    ) {
        clearSession();
        emitSessionInvalidated(getWindow());
        stopLiveConnection();
    }

    return result;
}
