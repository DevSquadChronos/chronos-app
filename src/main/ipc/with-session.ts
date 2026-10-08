import type { BrowserWindow } from 'electron';
import { clearSession, readSession } from '@/main/services/storage';
import { stopLiveConnection } from '@/main/services/live-updates';
import { emitSessionInvalidated } from './auth-events';
import { TASKS_ERROR_CODE, type TasksError } from '@/contracts/organizations';
import type { Outcome } from '@/main/types/global';

export async function withSession<T>(
    getWindow: () => BrowserWindow | null,
    read: (token: string) => Promise<Outcome<T, TasksError>>
): Promise<Outcome<T, TasksError>> {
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
