import { useEffect, useState } from 'react';
import { TRAY_STATUS } from '@/contracts/tray';
import { TrustedDate } from '@/renderer/lib/trusted-clock';

const TICK_MS = 1000;

export default function useTrayElapsed(session, status) {
    const [, setTick] = useState(0);
    const runningSince = session?.runningSince ?? null;

    useEffect(() => {
        if (status !== TRAY_STATUS.RUNNING || runningSince === null) {
            return undefined;
        }

        let timer;

        function schedule() {
            const delay = TICK_MS - ((new TrustedDate().now() - runningSince) % TICK_MS);

            timer = setTimeout(() => {
                setTick((value) => value + 1);
                schedule();
            }, delay);
        }

        schedule();

        return () => clearTimeout(timer);
    }, [status, runningSince]);

    if (!session) {
        return 0;
    }

    const open =
        status === TRAY_STATUS.RUNNING && runningSince !== null
            ? Math.max(0, new TrustedDate().now() - runningSince)
            : 0;

    return session.dailyBaselineMs + session.durationMs + open;
}
