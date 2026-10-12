import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { TRAY_FLYOUT_MAX_DEPTH } from '@/contracts/tray';
import type { TrayMenuState } from '@/contracts/tray';
import type { TrayIpcDeps } from '@/main/types/tray';

const TRAY_CHANNELS = [
    'tray:get-menu-state',
    'tray:set-height',
    'tray:set-flyouts',
    'tray:sign-out',
    'tray:quit',
    'tray:dismiss'
] as const;

const setFlyoutsPayloadSchema = z.object({
    depth: z.number().int().min(0).max(TRAY_FLYOUT_MAX_DEPTH)
});
const setHeightPayloadSchema = z.object({ height: z.number().int().min(1).max(2000) });

function assertPopupSender(deps: TrayIpcDeps, event: IpcMainInvokeEvent, channel: string): void {
    const popup = deps.getPopupWebContents();

    if (
        !popup ||
        event.sender !== popup ||
        !event.senderFrame ||
        event.senderFrame !== popup.mainFrame
    ) {
        console.error(`[tray] rejected sender for ${channel}`);
        throw new Error('tray: unauthorized sender');
    }
}

export function registerTrayHandlers(ipc: IpcMain, deps: TrayIpcDeps): void {
    ipc.handle('tray:get-menu-state', async (event): Promise<TrayMenuState> => {
        assertPopupSender(deps, event, 'tray:get-menu-state');

        return deps.buildState();
    });

    ipc.handle('tray:set-height', async (event, payload: unknown): Promise<void> => {
        assertPopupSender(deps, event, 'tray:set-height');

        const parsed = setHeightPayloadSchema.safeParse(payload);

        if (!parsed.success) throw new Error('tray: invalid height');

        deps.setHeight(parsed.data.height);
    });

    ipc.handle('tray:set-flyouts', async (event, payload: unknown): Promise<void> => {
        assertPopupSender(deps, event, 'tray:set-flyouts');

        const parsed = setFlyoutsPayloadSchema.safeParse(payload);

        if (!parsed.success) throw new Error('tray: invalid flyout depth');

        deps.setFlyouts(parsed.data.depth);
    });

    ipc.handle('tray:sign-out', async (event): Promise<void> => {
        assertPopupSender(deps, event, 'tray:sign-out');

        deps.hidePopup();
        await deps.signOut();
    });

    ipc.handle('tray:quit', async (event): Promise<void> => {
        assertPopupSender(deps, event, 'tray:quit');

        deps.quit();
    });

    ipc.handle('tray:dismiss', async (event): Promise<void> => {
        assertPopupSender(deps, event, 'tray:dismiss');

        deps.dismissPopup();
    });
}

export function unregisterTrayHandlers(ipc: IpcMain): void {
    for (const channel of TRAY_CHANNELS) ipc.removeHandler(channel);
}
