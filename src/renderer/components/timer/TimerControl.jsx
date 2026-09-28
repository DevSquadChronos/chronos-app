import { Pause, Play } from 'lucide-react';
import { Button } from '@/renderer/components/ui/button';
import { TIMER_STATUS } from '@/renderer/lib/status';

export default function TimerControl({ status, onStart, onPause, onResume }) {
    if (status === TIMER_STATUS.RUNNING) {
        return (
            <Button variant="danger" size="lg" onClick={onPause}>
                <Pause />
                Pause
            </Button>
        );
    }

    if (status === TIMER_STATUS.PAUSED) {
        return (
            <Button size="lg" onClick={onResume}>
                <Play />
                Resume
            </Button>
        );
    }

    return (
        <Button size="lg" disabled={status === TIMER_STATUS.IDLE} onClick={onStart}>
            <Play />
            Start Timer
        </Button>
    );
}
