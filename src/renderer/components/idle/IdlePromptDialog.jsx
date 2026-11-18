import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/renderer/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/renderer/components/ui/dialog';
import useIdlePrompt from '@/renderer/hooks/use-idle-prompt';
import { formatElapsed } from '@/renderer/lib/utils';

const TICK_MS = 1000;

export default function IdlePromptDialog() {
    const { t } = useTranslation();
    const { prompt, deciding, working, notWorking, dismiss } = useIdlePrompt();
    const [now, setNow] = useState(() => Date.now());
    const idleStartedAt = prompt?.idleStartedAt ?? null;

    useEffect(() => {
        if (idleStartedAt === null) {
            return undefined;
        }

        const idleSince = Date.parse(idleStartedAt);
        let timer;

        function schedule() {
            const delay = TICK_MS - ((Date.now() - idleSince) % TICK_MS);

            timer = setTimeout(() => {
                setNow(Date.now());
                schedule();
            }, delay);
        }

        setNow(Date.now());
        schedule();

        return () => clearTimeout(timer);
    }, [prompt?.episodeId, idleStartedAt]);

    if (!prompt) {
        return null;
    }

    const idleMs = Math.max(prompt.idleMs, now - Date.parse(prompt.idleStartedAt));

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !deciding) {
                    dismiss(prompt.episodeId);
                }
            }}
        >
            <DialogContent
                className="gap-6 p-8 sm:max-w-md"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    event.currentTarget.focus();
                }}
                onEscapeKeyDown={(event) => event.preventDefault()}
                onPointerDownOutside={(event) => event.preventDefault()}
                onInteractOutside={(event) => event.preventDefault()}
            >
                <DialogHeader className="gap-3">
                    <DialogTitle className="text-2xl leading-snug font-semibold">
                        {t('idle.title')}
                    </DialogTitle>
                    <DialogDescription className="text-base">
                        {t('idle.stillTracking', {
                            task: prompt.task.title,
                            project: prompt.task.projectName
                        })}
                    </DialogDescription>
                </DialogHeader>

                <p className="text-center text-lg font-medium tabular-nums">
                    {t('idle.idleFor', { duration: formatElapsed(idleMs) })}
                </p>

                <DialogFooter className="gap-3">
                    <Button
                        variant="outline"
                        size="lg"
                        className="min-w-40 text-muted-foreground uppercase"
                        disabled={deciding}
                        onClick={() => notWorking(prompt.episodeId)}
                    >
                        {t('idle.notWorking')}
                    </Button>
                    <Button
                        size="lg"
                        className="min-w-40 uppercase"
                        disabled={deciding}
                        onClick={() => working(prompt.episodeId)}
                    >
                        {t('idle.working')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
