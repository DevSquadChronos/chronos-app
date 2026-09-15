import { useEffect, useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import TaskListPanel from '@/screens/TaskListPanel';
import TaskDetailPanel from '@/screens/TaskDetailPanel';
import { MOCK_PROJECTS, MOCK_SELECTED_TASK } from '@/screens/timer-mock-data';
import { Card, CardContent } from '@/components/ui/card.tsx';

export default function TimerScreen({ email }) {
    const [organizations, setOrganizations] = useState([]);
    const [organizationsStatus, setOrganizationsStatus] = useState('loading');
    const [activeOrganizationId, setActiveOrganizationId] = useState(null);

    useEffect(() => {
        let cancelled = false;

        window.api?.organizations.list().then((result) => {
            if (cancelled) return;

            if (!result?.ok) {
                setOrganizations([]);
                setOrganizationsStatus('error');
                return;
            }

            const list = result.organizations;
            const initial = list.find((organization) => organization.isCurrent) ?? list[0];

            setOrganizations(list);
            setOrganizationsStatus('ready');
            setActiveOrganizationId(initial?.id ?? null);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <>
            <div className="bg-card">
                <TopBar />
                <WorkspaceBar
                    organizations={organizations}
                    activeOrganizationId={activeOrganizationId}
                    onSelectOrganization={setActiveOrganizationId}
                    emptyLabel={
                        organizationsStatus === 'error'
                            ? 'Organizations unavailable'
                            : 'No organizations yet'
                    }
                    email={email}
                />
            </div>

            <div className="min-h-0 flex-1 p-4">
                <Card className="h-full py-1">
                    <CardContent className="flex min-h-0 flex-1 p-1">
                        <TaskListPanel projects={MOCK_PROJECTS} />
                        <TaskDetailPanel task={MOCK_SELECTED_TASK} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
