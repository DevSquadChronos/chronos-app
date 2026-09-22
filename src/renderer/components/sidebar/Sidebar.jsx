import { LOAD_STATUS } from '@/lib/status';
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
    selectedItem,
    trackedTaskId,
    dailyMs,
    onSelectTask,
    onSelectRecentlyTimedTask,
    onRetry,
    email,
    name,
    avatar,
    dark,
    onToggleDark,
    onSignedOut,
    searchInputRef
}) {
    const isRecentlyTimedSelected = selectedItem?.section === 'recently-timed';
    const isProjectsSelected = selectedItem?.section === 'projects';

    return (
        <aside
            role="navigation"
            aria-label="Tasks"
            className="flex h-full w-72 shrink-0 flex-col border-r border-border bg-card xl:w-80"
        >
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
                ref={searchInputRef}
                value={search}
                onChange={onSearchChange}
                hidden={tasksStatus === LOAD_STATUS.EMPTY}
            />

            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto [scrollbar-gutter:stable]">
                {!searchTerm && (
                    <RecentlyTimedSection
                        tasks={tasks}
                        selectedTaskId={isRecentlyTimedSelected ? selectedItem.taskId : null}
                        trackedTaskId={trackedTaskId}
                        dailyMs={dailyMs}
                        onSelectTask={onSelectRecentlyTimedTask}
                        autoExpandProjectId={isRecentlyTimedSelected ? autoExpandProjectId : null}
                    />
                )}

                <SidebarTree
                    status={tasksStatus}
                    errorCode={tasksError}
                    projects={projects}
                    searchTerm={searchTerm}
                    autoExpandProjectId={isProjectsSelected ? autoExpandProjectId : null}
                    selectedTaskId={isProjectsSelected ? selectedItem.taskId : null}
                    trackedTaskId={trackedTaskId}
                    dailyMs={dailyMs}
                    onSelectTask={onSelectTask}
                    onRetry={onRetry}
                />
            </div>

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
