import { Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function TimerControl({ status, onStart, onPause, onResume }) {
    if (status === 'running') {
        return (
            <Button variant="danger" size="lg" onClick={onPause}>
                <Pause className="fill-current" />
                Pause
            </Button>
        );
    }

    if (status === 'paused') {
        return (
            <Button size="lg" onClick={onResume}>
                <Play className="fill-current" />
                Resume
            </Button>
        );
    }

    return (
        <Button size="lg" disabled={status === 'idle'} onClick={onStart}>
            <Play className="fill-current" />
            Start Timer
        </Button>
    );
}
