import { useEffect, useState } from 'react';
import { Button } from '@/renderer/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';

const RECHECK_INTERVAL_MS = 3000;

export default function ScreenRecordingPermissionGate() {
    const [denied, setDenied] = useState(false);

    useEffect(() => {
        let cancelled = false;
        let interval = null;

        function checkStatus() {
            window.api?.permissions?.getScreenRecordingStatus().then((status) => {
                if (cancelled) {
                    return;
                }

                const isDenied = status === 'denied';
                setDenied(isDenied);

                if (!isDenied && interval !== null) {
                    clearInterval(interval);
                    interval = null;
                }
            });
        }

        checkStatus();
        interval = setInterval(checkStatus, RECHECK_INTERVAL_MS);

        return () => {
            cancelled = true;

            if (interval !== null) {
                clearInterval(interval);
            }
        };
    }, []);

    return (
        <Dialog open={denied} onOpenChange={() => {}}>
            <DialogContent
                showCloseButton={false}
                onEscapeKeyDown={(event) => event.preventDefault()}
                onPointerDownOutside={(event) => event.preventDefault()}
                onInteractOutside={(event) => event.preventDefault()}
            >
                <DialogHeader>
                    <DialogTitle>Screen recording permission required</DialogTitle>
                    <DialogDescription>
                        Time tracking needs screen-recording access to capture activity screenshots.
                        Grant the permission in System Settings, then this dialog will close on its
                        own.
                    </DialogDescription>
                </DialogHeader>

                <DialogFooter>
                    <Button onClick={() => window.api?.permissions?.openScreenRecordingSettings()}>
                        Open System Settings
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
