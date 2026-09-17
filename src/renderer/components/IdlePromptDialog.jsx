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
import { formatCountdown, formatElapsed } from '@/lib/utils';

const RING_SIZE = 176;
const RING_STROKE = 5;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = RING_CENTER - RING_STROKE;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function CountdownRing({ remainingMs, windowMs }) {
    const left = windowMs > 0 ? Math.min(1, Math.max(0, remainingMs / windowMs)) : 0;

    return (
        <div className="relative size-44">
            <svg
                className="size-full -rotate-90"
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
            >
                <circle
                    cx={RING_CENTER}
                    cy={RING_CENTER}
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth={RING_STROKE}
                    className="stroke-muted"
                />
                <circle
                    cx={RING_CENTER}
                    cy={RING_CENTER}
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={RING_LENGTH}
                    strokeDashoffset={RING_LENGTH * (1 - left)}
                    className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
                />
            </svg>

            <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-5xl font-light text-primary tabular-nums">
                    {formatCountdown(remainingMs)}
                </span>
            </div>
        </div>
    );
}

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
                        Tracking is paused on {prompt.task.title} · {prompt.task.projectName}. You
                        have been away for {formatElapsed(idleMs)}.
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
