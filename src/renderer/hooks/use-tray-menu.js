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
    const [flyoutSide, setFlyoutSide] = useState('right');

    useEffect(() => {
        const unsubscribe = window.api?.tray.onShown((info) => {
            setFlyoutSide(info?.flyoutSide === 'left' ? 'left' : 'right');
            setShownCount((count) => count + 1);
        });

        return () => unsubscribe?.();
    }, []);

    const dismiss = () => run(() => window.api.tray.dismiss());
    const runThenDismiss = async (command) => {
        await run(command);
        await dismiss();
    };

    const actions = {
        pauseResume: () =>
            runThenDismiss(() =>
                state.status === TRAY_STATUS.RUNNING
                    ? window.api.tracking.pause()
                    : window.api.tracking.resume()
            ),
        switchTask: (task) =>
            runThenDismiss(() =>
                window.api.tracking.switchTask({
                    organizationSlug: state.organizationSlug,
                    taskId: task.id,
                    taskTitle: task.title,
                    projectName: task.projectName
                })
            ),
        setFlyouts: (depth) => run(() => window.api.tray.setFlyouts(depth)),
        signOut: () => run(() => window.api.tray.signOut()),
        quit: () => run(() => window.api.tray.quit()),
        dismiss
    };

    return { state, shownCount, flyoutSide, actions };
}
