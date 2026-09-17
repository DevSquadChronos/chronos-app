import type { IpcMain } from 'electron';
import { z } from 'zod';
import { getPendingPrompt, markNotWorking, markWorking } from '../services/idle';
import { IDLE_ERROR_CODE, type GetIdlePromptResult, type IdleResult } from '../../contracts/idle';

const episodePayloadSchema = z.object({ episodeId: z.uuid() });

function answer(payload: unknown, resolve: (episodeId: string) => IdleResult): IdleResult {
    const parsed = episodePayloadSchema.safeParse(payload);

    if (!parsed.success) {
        return { ok: false, error: { code: IDLE_ERROR_CODE.UNKNOWN_ERROR } };
    }

    return resolve(parsed.data.episodeId);
}

export function registerIdleHandlers(ipc: IpcMain): void {
    ipc.handle('idle:get-prompt', async (): Promise<GetIdlePromptResult> => {
        return { ok: true, prompt: getPendingPrompt() };
    });

    ipc.handle('idle:working', async (_event, payload: unknown): Promise<IdleResult> => {
        return answer(payload, markWorking);
    });

    ipc.handle('idle:not-working', async (_event, payload: unknown): Promise<IdleResult> => {
        return answer(payload, markNotWorking);
    });
}
