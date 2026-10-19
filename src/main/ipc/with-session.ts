import type { BrowserWindow } from 'electron';
import { clearSession, readSession } from '@/main/services/storage';
import { stopLiveConnection } from '@/main/services/live-updates';
import { emitSessionInvalidated } from './auth-events';
import { TASKS_ERROR_CODE, type TasksError } from '@/contracts/organizations';
import type { BaseError } from '@/contracts/errors';
import type { Outcome } from '@/main/types/global';

export async function withSession<T, E extends BaseError<string> = TasksError>(
    getWindow: () => BrowserWindow | null,
    read: (token: string) => Promise<Outcome<T, E>>
): Promise<Outcome<T, E | TasksError>> {
    const session = readSession();

    if (!session) {
        return { ok: false, error: { code: TASKS_ERROR_CODE.SESSION_EXPIRED } };
    }

    const result = await read(session.token);

    if (!result.ok && result.error.code === TASKS_ERROR_CODE.SESSION_EXPIRED) {
        clearSession();
        emitSessionInvalidated(getWindow());
        stopLiveConnection();
    }

    return result;
}
