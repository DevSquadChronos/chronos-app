import TopBar from '@/components/layout/TopBar';
import WorkspaceBar from '@/components/layout/WorkspaceBar';
import TaskListPanel from '@/screens/TaskListPanel';
import TaskDetailPanel from '@/screens/TaskDetailPanel';
import { MOCK_PROJECTS, MOCK_SELECTED_TASK, MOCK_WORKSPACE } from '@/screens/timer-mock-data';
import { Card, CardContent } from '@/components/ui/card.tsx';

export default function TimerScreen({ email }) {
    return (
        <>
            <div className="bg-card">
                <TopBar />
                <WorkspaceBar workspace={MOCK_WORKSPACE} email={email} />
            </div>

            <div className="p-4 h-screen">
                <Card className="h-full">
                    <CardContent className="flex min-h-0 flex-1">
                        <TaskListPanel projects={MOCK_PROJECTS} />
                        <TaskDetailPanel task={MOCK_SELECTED_TASK} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
