import { useEffect, useState } from 'react';
import { UPDATE_STATE } from '@/contracts/update';
import { Button } from '@/renderer/components/ui/button';
import { Progress } from '@/renderer/components/ui/progress';

const INITIAL = { state: UPDATE_STATE.IDLE, version: null, percent: null, message: null };

const STATUS_TEXT = {
    [UPDATE_STATE.IDLE]: 'Check for the latest version.',
    [UPDATE_STATE.CHECKING]: 'Checking for updates…',
    [UPDATE_STATE.UP_TO_DATE]: "You're on the latest version.",
    [UPDATE_STATE.DOWNLOADING]: 'Downloading update…'
};

function statusText(status) {
    if (status.state === UPDATE_STATE.ERROR) {
        return status.message ?? 'Could not check for updates.';
    }

    if (status.state === UPDATE_STATE.AVAILABLE) {
        return status.version
            ? `Chronos ${status.version} is available.`
            : 'An update is available.';
    }

    if (status.state === UPDATE_STATE.DOWNLOADED) {
        return status.version
            ? `Chronos ${status.version} is ready to install.`
            : 'Update ready to install.';
    }

    return STATUS_TEXT[status.state] ?? '';
}

export default function UpdatesCard() {
    const [status, setStatus] = useState(INITIAL);

    useEffect(() => {
        let active = true;

        window.api?.updates.getStatus().then((next) => {
            if (active && next) setStatus(next);
        });

        const unsubscribe = window.api?.updates.onStatusChanged((next) => setStatus(next));

        return () => {
            active = false;
            unsubscribe?.();
        };
    }, []);

    const busy =
        status.state === UPDATE_STATE.CHECKING || status.state === UPDATE_STATE.DOWNLOADING;
    const available = status.state === UPDATE_STATE.AVAILABLE;
    const downloaded = status.state === UPDATE_STATE.DOWNLOADED;

    return (
        <section className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Updates</h3>
            <p className="text-sm text-muted-foreground">{statusText(status)}</p>

            {status.state === UPDATE_STATE.DOWNLOADING && status.percent !== null && (
                <Progress value={status.percent} />
            )}

            <div className="flex gap-2">
                <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => window.api?.updates.check()}
                >
                    {status.state === UPDATE_STATE.CHECKING ? 'Checking…' : 'Check for updates'}
                </Button>

                {(available || downloaded) && (
                    <Button onClick={() => window.api?.updates.quitAndInstall()}>
                        {downloaded ? 'Restart to update' : 'Download & install'}
                    </Button>
                )}
            </div>
        </section>
    );
}
