import { useEffect, useState } from 'react';
import { TRAY_STATUS } from '@/contracts/tray';
import useBridgeState from './use-bridge-state';

async function run(command) {
    try {
        const result = await command();

        if (result?.ok === false) {
            console.error('[tray-popup] action failed', result.error?.code);
        }
    } catch (error) {
        console.error(
            '[tray-popup] action failed',
            error instanceof Error ? error.message : 'unknown error'
        );
    }
}

export default function useTrayMenu() {
    const state = useBridgeState({
        read: () => window.api?.tray.getMenuState(),
        subscribe: (callback) => window.api?.tray.onMenuState(callback)
    });
    const [shownCount, setShownCount] = useState(0);

    useEffect(() => {
        const unsubscribe = window.api?.tray.onShown(() => setShownCount((count) => count + 1));

        return () => unsubscribe?.();
    }, []);

    const status = state?.status;
    const session = state?.session ?? null;
    const toInput = (task) => ({
        organizationSlug: state.organizationSlug,
        taskId: task.id,
        taskTitle: task.title,
        projectName: task.projectName
    });
    const pause = () => run(() => window.api.tracking.pause());
    const resume = () => run(() => window.api.tracking.resume());
    const start = (task) => run(() => window.api.tracking.start(toInput(task)));

    const actions = {
        pick: (task) => {
            if (task.id === session?.taskId) {
                return status === TRAY_STATUS.RUNNING ? pause() : resume();
            }

            if (!session) {
                return start(task);
            }

            return run(() => window.api.tracking.switchTask(toInput(task)));
        },
        primary: () => {
            if (status === TRAY_STATUS.RUNNING) {
                return pause();
            }

            if (status === TRAY_STATUS.PAUSED) {
                return resume();
            }

            if (state?.lastTask) {
                return start(state.lastTask);
            }
        },
        stop: () => {
            if (status === TRAY_STATUS.RUNNING) {
                return run(() => window.api.tracking.stop());
            }
        },
        editTime: async () => {
            const taskId = session?.taskId ?? state?.lastTask?.id;

            if (taskId === undefined) {
                return;
            }

            await run(() =>
                window.api.webApp.openTimeEdit({ organizationSlug: state.organizationSlug, taskId })
            );
            await run(() => window.api.tray.dismiss());
        },
        openWindow: () => run(() => window.api.tray.openWindow()),
        signOut: () => run(() => window.api.tray.signOut()),
        quit: () => run(() => window.api.tray.quit()),
        dismiss: () => run(() => window.api.tray.dismiss())
    };

    return { state, shownCount, actions };
}
