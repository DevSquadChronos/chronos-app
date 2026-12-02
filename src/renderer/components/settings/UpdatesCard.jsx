import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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

const STATUS_KEY = {
    [UPDATE_STATE.IDLE]: 'Check for the latest version.',
    [UPDATE_STATE.CHECKING]: 'Checking for updates…',
    [UPDATE_STATE.UP_TO_DATE]: "You're on the latest version.",
    [UPDATE_STATE.DOWNLOADING]: 'Downloading update…'
};

function statusText(status, t) {
    if (status.state === UPDATE_STATE.ERROR) {
        return status.message ?? t('Could not check for updates.');
    }

    if (status.state === UPDATE_STATE.AVAILABLE) {
        return status.version
            ? t('Chronos {{version}} is available.', { version: status.version })
            : t('An update is available.');
    }

    if (status.state === UPDATE_STATE.DOWNLOADING && status.percent === 100) {
        return t('Installing update…');
    }

    if (status.state === UPDATE_STATE.DOWNLOADED) {
        return status.version
            ? t('Chronos {{version}} is ready to install.', { version: status.version })
            : t('Update ready to install.');
    }

    return STATUS_KEY[status.state] ? t(STATUS_KEY[status.state]) : '';
}

export default function UpdatesCard() {
    const { t } = useTranslation();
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
            <h3 className="text-xl leading-none font-medium text-foreground">{t('Updates')}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{statusText(status, t)}</p>

            {status.state === UPDATE_STATE.DOWNLOADING && status.percent !== null && (
                <Progress value={status.percent} />
            )}

            <div className="flex gap-2">
                <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => window.api?.updates.check()}
                >
                    {status.state === UPDATE_STATE.CHECKING
                        ? t('Checking…')
                        : t('Check for updates')}
                </Button>

                {(available || downloaded) && (
                    <Button onClick={startInstall}>
                        {downloaded ? t('Restart to update') : t('Download & install')}
                    </Button>
                )}
            </div>

            <Dialog open={confirmOpen} onOpenChange={(next) => !pausing && setConfirmOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('Pause tracking and update?')}</DialogTitle>
                        <DialogDescription>
                            {t(
                                'The timer is running. Updating restarts Chronos, so the timer is paused first and the time tracked so far is saved. Resume it once the new version opens.'
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            disabled={pausing}
                            onClick={() => setConfirmOpen(false)}
                        >
                            {t('Cancel')}
                        </Button>
                        <Button disabled={pausing} onClick={pauseAndInstall}>
                            {pausing ? t('Pausing…') : t('Pause tracking and update')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
