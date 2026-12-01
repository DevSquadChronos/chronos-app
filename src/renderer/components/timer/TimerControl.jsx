import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/renderer/components/ui/button';
import { TIMER_STATUS } from '@/renderer/lib/status';

export default function TimerControl({ status, onPause, onResume }) {
    const { t } = useTranslation();

    if (status === TIMER_STATUS.RUNNING) {
        return (
            <Button variant="danger" size="lg" className="min-w-36" onClick={onPause}>
                <Pause />
                {t('Pause')}
            </Button>
        );
    }

    if (status === TIMER_STATUS.PAUSED) {
        return (
            <Button size="lg" className="min-w-36" onClick={onResume}>
                <Play />
                {t('Resume')}
            </Button>
        );
    }

    return (
        <Button size="lg" className="min-w-36" disabled>
            <Play />
            {t('Start tracking')}
        </Button>
    );
}
