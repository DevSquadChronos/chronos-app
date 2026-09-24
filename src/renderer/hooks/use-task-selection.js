import { useContext } from 'react';
import { TimerWorkspaceContext } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function useTaskSelection() {
    const context = useContext(TimerWorkspaceContext);

    if (!context) {
        throw new Error('useTaskSelection must be used within a TimerWorkspaceProvider');
    }

    return context.taskSelection;
}
