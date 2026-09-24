import { useContext } from 'react';
import { TimerWorkspaceContext } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function useTrackingContext() {
    const context = useContext(TimerWorkspaceContext);

    if (!context) {
        throw new Error('useTrackingContext must be used within a TimerWorkspaceProvider');
    }

    return context.tracking;
}
