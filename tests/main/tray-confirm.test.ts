import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackingSnapshot } from '@/contracts/tracking';
import { TRACKING_STATUS } from '@/contracts/tracking';
import {
    alertOfflineSignOutBlocked,
    alertSignOutBlocked,
    confirmSignOut
} from '@/main/native/tray/confirm';

const { showMessageBox } = vi.hoisted(() => ({ showMessageBox: vi.fn() }));

vi.mock('electron', () => ({ dialog: { showMessageBox } }));

function snapshot(status: TrackingSnapshot['status']): TrackingSnapshot {
    return { status } as TrackingSnapshot;
}

describe('tray sign-out dialogs', () => {
    beforeEach(() => {
        showMessageBox.mockReset();
        showMessageBox.mockResolvedValue({ response: 0 });
    });

    describe('confirmSignOut', () => {
        it('asks to pause and sign out while the timer runs', async () => {
            await confirmSignOut(snapshot(TRACKING_STATUS.RUNNING));

            expect(showMessageBox).toHaveBeenCalledWith({
                type: 'question',
                buttons: ['Cancel', 'Pause tracking and sign out'],
                defaultId: 0,
                cancelId: 0,
                message: 'Pause tracking and sign out?',
                detail: 'The timer is running. Signing out pauses it first so the time tracked so far is saved.'
            });
        });

        it('confirms when the user picks the sign-out button', async () => {
            showMessageBox.mockResolvedValue({ response: 1 });

            await expect(confirmSignOut(snapshot(TRACKING_STATUS.RUNNING))).resolves.toBe(true);
        });

        it('does not sign out when the user cancels a running timer', async () => {
            showMessageBox.mockResolvedValue({ response: 0 });

            await expect(confirmSignOut(snapshot(TRACKING_STATUS.RUNNING))).resolves.toBe(false);
        });

        it('explains that a paused entry is already saved', async () => {
            await confirmSignOut(snapshot(TRACKING_STATUS.PAUSED));

            expect(showMessageBox).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'Sign out?',
                    detail: 'Your paused time entry is already saved. It will be waiting when you sign in again.',
                    buttons: ['Cancel', 'Sign out']
                })
            );
        });

        it('warns that sign-in is needed again when no timer is known', async () => {
            showMessageBox.mockResolvedValue({ response: 1 });

            await expect(confirmSignOut(null)).resolves.toBe(true);
            expect(showMessageBox).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'Sign out?',
                    detail: "You'll need to sign in again to continue tracking time.",
                    buttons: ['Cancel', 'Sign out']
                })
            );
        });
    });

    describe('alertOfflineSignOutBlocked', () => {
        it('tells the user to reconnect before signing out', async () => {
            await alertOfflineSignOutBlocked();

            expect(showMessageBox).toHaveBeenCalledWith({
                type: 'warning',
                buttons: ['OK'],
                defaultId: 0,
                message: "You're offline",
                detail: 'Reconnect to the internet before signing out so your tracked time can finish syncing.'
            });
        });
    });

    describe('alertSignOutBlocked', () => {
        it('uses the singular for one unsynced item', async () => {
            await alertSignOutBlocked(1);

            expect(showMessageBox).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'warning',
                    message: "Can't sign out yet",
                    detail: expect.stringMatching(/^1 unsynced item couldn't be sent/)
                })
            );
        });

        it('uses the plural for several unsynced items', async () => {
            await alertSignOutBlocked(3);

            expect(showMessageBox).toHaveBeenCalledWith(
                expect.objectContaining({
                    detail: expect.stringMatching(/^3 unsynced items couldn't be sent/)
                })
            );
        });
    });
});
