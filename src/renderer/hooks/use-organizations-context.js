import { useContext } from 'react';
import { TimerWorkspaceContext } from '@/renderer/contexts/TimerWorkspaceProvider';

export default function useOrganizationsContext() {
    const context = useContext(TimerWorkspaceContext);

    if (!context) {
        throw new Error('useOrganizationsContext must be used within a TimerWorkspaceProvider');
    }

    return context.organizations;
}
