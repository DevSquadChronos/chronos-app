import type { IpcMain } from 'electron';
import { z } from 'zod';
import { getPendingPrompt, markNotWorking, markWorking } from '@/main/services/idle';
import { IPC_CHANNELS } from '@/contracts/channels';
import { IDLE_ERROR_CODE, type GetIdlePromptResult, type IdleResult } from '@/contracts/idle';

const episodePayloadSchema = z.object({ episodeId: z.uuid() });

function answer(payload: unknown, resolve: (episodeId: string) => IdleResult): IdleResult {
    const parsed = episodePayloadSchema.safeParse(payload);

    if (!parsed.success) {
        return { ok: false, error: { code: IDLE_ERROR_CODE.UNKNOWN_ERROR } };
    }

    return resolve(parsed.data.episodeId);
}

export function registerIdleHandlers(ipc: IpcMain): void {
    ipc.handle(IPC_CHANNELS.idle.getPrompt, async (): Promise<GetIdlePromptResult> => {
        return { ok: true, prompt: getPendingPrompt() };
    });

    ipc.handle(IPC_CHANNELS.idle.working, async (_event, payload: unknown): Promise<IdleResult> => {
        return answer(payload, markWorking);
    });

    ipc.handle(
        IPC_CHANNELS.idle.notWorking,
        async (_event, payload: unknown): Promise<IdleResult> => {
            return answer(payload, markNotWorking);
        }
    );
}
