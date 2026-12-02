import { useEffect, useState } from 'react';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { UPDATE_STATE } from '@/contracts/update';
import { Button } from '@/renderer/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';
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

    if (status.state === UPDATE_STATE.DOWNLOADING && status.percent === 100) {
        return 'Installing update…';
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
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [pausing, setPausing] = useState(false);

    useEffect(() => {
        let active = true;

        window.api?.updates.getStatus().then((next) => {
            if (active && next) {
                setStatus(next);
            }
        });

        const unsubscribe = window.api?.updates.onStatusChanged((next) => setStatus(next));

        return () => {
            active = false;
            unsubscribe?.();
        };
    }, []);

    async function startInstall() {
        const result = await window.api?.tracking?.getState();

        if (result?.ok && result.tracking?.status === TRACKING_STATUS.RUNNING) {
            setConfirmOpen(true);

            return;
        }

        window.api?.updates.quitAndInstall();
    }

    async function pauseAndInstall() {
        if (pausing) {
            return;
        }

        setPausing(true);

        try {
            await window.api?.tracking.pause();
            setConfirmOpen(false);
            window.api?.updates.quitAndInstall();
        } finally {
            setPausing(false);
        }
    }

    const busy =
        status.state === UPDATE_STATE.CHECKING || status.state === UPDATE_STATE.DOWNLOADING;
    const available = status.state === UPDATE_STATE.AVAILABLE;
    const downloaded = status.state === UPDATE_STATE.DOWNLOADED;

    return (
        <section className="space-y-5">
            <h3 className="text-xl leading-none font-medium text-foreground">Updates</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{statusText(status)}</p>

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
                    <Button onClick={startInstall}>
                        {downloaded ? 'Restart to update' : 'Download & install'}
                    </Button>
                )}
            </div>

            <Dialog open={confirmOpen} onOpenChange={(next) => !pausing && setConfirmOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Pause tracking and update?</DialogTitle>
                        <DialogDescription>
                            The timer is running. Updating restarts Chronos, so the timer is paused
                            first and the time tracked so far is saved. Resume it once the new
                            version opens.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            disabled={pausing}
                            onClick={() => setConfirmOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button disabled={pausing} onClick={pauseAndInstall}>
                            {pausing ? 'Pausing…' : 'Pause tracking and update'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
