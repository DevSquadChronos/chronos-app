import { useContext } from 'react';
import { TimerWorkspaceContext } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function useTaskList() {
    const context = useContext(TimerWorkspaceContext);

    if (!context) {
        throw new Error('useTaskList must be used within a TimerWorkspaceProvider');
    }

    return context.taskList;
}
