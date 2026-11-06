import { Pause, Play } from 'lucide-react';
import { Button } from '@/renderer/components/ui/button';
import { TIMER_STATUS } from '@/renderer/lib/status';

export default function TimerControl({ status, onPause, onResume }) {
    if (status === TIMER_STATUS.RUNNING) {
        return (
            <Button variant="danger" size="lg" className="min-w-36" onClick={onPause}>
                <Pause />
                Pause
            </Button>
        );
    }

    if (status === TIMER_STATUS.PAUSED) {
        return (
            <Button size="lg" className="min-w-36" onClick={onResume}>
                <Play />
                Resume
            </Button>
        );
    }

    return (
        <Button size="lg" className="min-w-36" disabled>
            <Play />
            Start tracking
        </Button>
    );
}
