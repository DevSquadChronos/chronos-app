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
    [UPDATE_STATE.IDLE]: 'settings.updates.status.idle',
    [UPDATE_STATE.CHECKING]: 'settings.updates.status.checking',
    [UPDATE_STATE.UP_TO_DATE]: 'settings.updates.status.upToDate',
    [UPDATE_STATE.DOWNLOADING]: 'settings.updates.status.downloading'
};

function statusText(status, t) {
    if (status.state === UPDATE_STATE.ERROR) {
        return status.message ?? t('settings.updates.status.error');
    }

    if (status.state === UPDATE_STATE.AVAILABLE) {
        return status.version
            ? t('settings.updates.status.availableVersion', { version: status.version })
            : t('settings.updates.status.availableGeneric');
    }

    if (status.state === UPDATE_STATE.DOWNLOADING && status.percent === 100) {
        return t('settings.updates.status.installing');
    }

    if (status.state === UPDATE_STATE.DOWNLOADED) {
        return status.version
            ? t('settings.updates.status.readyVersion', { version: status.version })
            : t('settings.updates.status.readyGeneric');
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
        <section className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">{t('settings.updates.title')}</h3>
            <p className="text-sm text-muted-foreground">{statusText(status, t)}</p>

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
                        ? t('settings.updates.checking')
                        : t('settings.updates.check')}
                </Button>

                {(available || downloaded) && (
                    <Button onClick={startInstall}>
                        {downloaded
                            ? t('settings.updates.restart')
                            : t('settings.updates.downloadInstall')}
                    </Button>
                )}
            </div>

            <Dialog open={confirmOpen} onOpenChange={(next) => !pausing && setConfirmOpen(next)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('settings.updates.pauseConfirmTitle')}</DialogTitle>
                        <DialogDescription>
                            {t('settings.updates.pauseConfirmBody')}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            disabled={pausing}
                            onClick={() => setConfirmOpen(false)}
                        >
                            {t('settings.updates.cancel')}
                        </Button>
                        <Button disabled={pausing} onClick={pauseAndInstall}>
                            {pausing
                                ? t('settings.updates.pausing')
                                : t('settings.updates.pauseButton')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
