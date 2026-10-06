import { useEffect, useState } from 'react';
import { Button } from '@/renderer/components/ui/button';
import CountdownRing from '@/renderer/components/idle/CountdownRing';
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

export default function IdlePromptDialog() {
    const { prompt, deciding, working, notWorking } = useIdlePrompt();
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!prompt) return undefined;

        setNow(Date.now());

        const id = setInterval(() => setNow(Date.now()), 1000);

        return () => clearInterval(id);
    }, [prompt]);

    if (!prompt) return null;

    const idleMs = Math.max(prompt.idleMs, now - Date.parse(prompt.idleStartedAt));
    const remainingMs = Math.max(0, prompt.expiresAt - now);

    return (
        <Dialog open onOpenChange={() => {}}>
            <DialogContent
                className="gap-6 p-8 sm:max-w-md"
                showCloseButton={false}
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
                        Hi. It seems kind of quiet. Are you still working?
                    </DialogTitle>
                    <DialogDescription className="text-base">
                        Still tracking {prompt.task.title} · {prompt.task.projectName}. You have
                        been away for {formatElapsed(idleMs)}, and the timer stops when this runs
                        out.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex justify-center py-2">
                    <CountdownRing remainingMs={remainingMs} windowMs={prompt.responseWindowMs} />
                </div>

                <DialogFooter className="gap-3">
                    <Button
                        variant="outline"
                        size="lg"
                        className="min-w-40 text-muted-foreground uppercase"
                        disabled={deciding}
                        onClick={() => notWorking(prompt.episodeId)}
                    >
                        Not working
                    </Button>
                    <Button
                        size="lg"
                        className="min-w-40 uppercase"
                        disabled={deciding}
                        onClick={() => working(prompt.episodeId)}
                    >
                        Working
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
