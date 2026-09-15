import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';
import useIdlePrompt from '@/hooks/use-idle-prompt';
import { formatElapsed } from '@/lib/utils';

export default function IdlePromptDialog() {
    const { prompt, deciding, keep, discard } = useIdlePrompt();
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
                showCloseButton={false}
                onEscapeKeyDown={(event) => event.preventDefault()}
                onPointerDownOutside={(event) => event.preventDefault()}
                onInteractOutside={(event) => event.preventDefault()}
            >
                <DialogHeader>
                    <DialogTitle>You were away</DialogTitle>
                    <DialogDescription>
                        Tracking is paused on {prompt.task.title} · {prompt.task.projectName}. Keep
                        the time you were idle as tracked work, or discard it.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col items-center gap-1 py-2">
                    <span className="font-mono text-3xl tabular-nums">{formatElapsed(idleMs)}</span>
                    <p className="text-sm text-muted-foreground">
                        Discarded automatically in {formatElapsed(remainingMs)}
                    </p>
                </div>

                <DialogFooter>
                    <Button
                        variant="outline"
                        disabled={deciding}
                        onClick={() => discard(prompt.episodeId)}
                    >
                        Discard idle time
                    </Button>
                    <Button disabled={deciding} onClick={() => keep(prompt.episodeId)}>
                        Keep idle time
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
