import { useState } from 'react';
import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import TaskListPanel from '@/screens/TaskListPanel';
import TaskDetailPanel from '@/screens/TaskDetailPanel';
import { MOCK_ORGANIZATIONS, MOCK_PROJECTS, MOCK_SELECTED_TASK } from '@/screens/timer-mock-data';
import { Card, CardContent } from '@/components/ui/card.tsx';

export default function TimerScreen({ email }) {
    const [activeOrganizationId, setActiveOrganizationId] = useState(MOCK_ORGANIZATIONS[0].id);

    return (
        <>
            <div className="bg-card">
                <TopBar />
                <WorkspaceBar
                    organizations={MOCK_ORGANIZATIONS}
                    activeOrganizationId={activeOrganizationId}
                    onSelectOrganization={setActiveOrganizationId}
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
