import { LOAD_STATUS } from '@/lib/status';
import { ScrollArea } from '@/components/ui/scroll-area';
import SidebarBrandHeader from './SidebarBrandHeader';
import SidebarInfoHeader from './SidebarInfoHeader';
import OrganizationSwitcher from './OrganizationSwitcher';
import RecentlyTimedSection from './RecentlyTimedSection';
import SidebarSearch from './SidebarSearch';
import SidebarTree from './SidebarTree';
import SidebarFooter from './SidebarFooter';

export default function Sidebar({
    organizations,
    activeOrganizationId,
    onSelectOrganization,
    tasks,
    tasksStatus,
    tasksError,
    projects,
    search,
    searchTerm,
    onSearchChange,
    autoExpandProjectId,
    selectedTaskId,
    trackedTaskId,
    dailyMs,
    onSelectTask,
    onRetry,
    email,
    name,
    avatar,
    dark,
    onToggleDark,
    onSignedOut
}) {
    return (
        <aside className="flex h-full w-72 shrink-0 flex-col border-r border-border bg-card xl:w-80">
            <SidebarBrandHeader />
            <SidebarInfoHeader />

            {organizations.length > 1 && (
                <div className="px-2 pt-2">
                    <OrganizationSwitcher
                        organizations={organizations}
                        activeOrganizationId={activeOrganizationId}
                        onSelect={onSelectOrganization}
                    />
                </div>
            )}

            <SidebarSearch
                value={search}
                onChange={onSearchChange}
                hidden={tasksStatus === LOAD_STATUS.EMPTY}
            />

            <ScrollArea className="min-h-0 flex-1">
                <div className="flex flex-col gap-6">
                    {!searchTerm && (
                        <RecentlyTimedSection
                            tasks={tasks}
                            selectedTaskId={selectedTaskId}
                            trackedTaskId={trackedTaskId}
                            dailyMs={dailyMs}
                            onSelectTask={onSelectTask}
                        />
                    )}

                    <SidebarTree
                        status={tasksStatus}
                        errorCode={tasksError}
                        projects={projects}
                        searchTerm={searchTerm}
                        autoExpandProjectId={autoExpandProjectId}
                        selectedTaskId={selectedTaskId}
                        trackedTaskId={trackedTaskId}
                        dailyMs={dailyMs}
                        onSelectTask={onSelectTask}
                        onRetry={onRetry}
                    />
                </div>
            </ScrollArea>

            <SidebarFooter
                email={email}
                name={name}
                avatar={avatar}
                dark={dark}
                onToggleDark={onToggleDark}
                onSignedOut={onSignedOut}
            />
        </aside>
    );
}
