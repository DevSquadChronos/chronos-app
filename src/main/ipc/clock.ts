import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { ClockNow } from '@/contracts/clock';
import { isClockVerified, onClockChanged, TrustedDate } from '@/main/services/clock';
import type { ClockIpcDeps } from '@/main/types/clock';
import { emitClockChanged } from './clock-events';

function isAllowedSender(deps: ClockIpcDeps, event: IpcMainInvokeEvent): boolean {
    const win = deps.getMainWindow();

    if (win && !win.isDestroyed() && event.sender === win.webContents) {
        return true;
    }

    const popup = deps.getPopupWebContents();

    return (
        popup !== null &&
        event.sender === popup &&
        !!event.senderFrame &&
        event.senderFrame === popup.mainFrame
    );
}

export function registerClockHandlers(ipc: IpcMain, deps: ClockIpcDeps): () => void {
    ipc.handle('clock:get-now', (event): ClockNow => {
        if (!isAllowedSender(deps, event)) {
            console.error('[clock] rejected sender for clock:get-now');

            throw new Error('clock: unauthorized sender');
        }

        return { nowMs: new TrustedDate().now(), verified: isClockVerified() };
    });

    return onClockChanged(() => emitClockChanged(deps.getMainWindow(), deps.getPopupWebContents()));
}
