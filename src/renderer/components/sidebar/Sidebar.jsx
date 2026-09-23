import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { LOAD_STATUS } from '@/lib/status';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import useSidebarCollapse from '@/hooks/use-sidebar-collapse';
import SidebarBrandHeader from './SidebarBrandHeader';
import SidebarInfoHeader from './SidebarInfoHeader';
import OrganizationSwitcher from './OrganizationSwitcher';
import RecentlyTimedSection from './RecentlyTimedSection';
import SidebarSearch from './SidebarSearch';
import SidebarTree from './SidebarTree';
import SidebarFooter from './SidebarFooter';

const RAIL_WIDTH_CLASS = 'w-20';
const EXPANDED_WIDTH_CLASS = 'w-72 xl:w-80';
const HOVER_SUPPRESS_MS = 400;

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
    searchInputRef,
    ref
}) {
    const { collapsed, collapse, expand, toggle, isNarrowViewport } = useSidebarCollapse();
    const [peeking, setPeeking] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const baseFooterTriggerRef = useRef(null);
    const overlayFooterTriggerRef = useRef(null);
    const suppressPeekUntilRef = useRef(0);
    const pendingSearchFocusRef = useRef(false);

    const handleToggle = useCallback(() => {
        if (isNarrowViewport) {
            setPeeking((current) => !current);
            return;
        }
        toggle();
    }, [isNarrowViewport, toggle]);

    const showOverlay = peeking || (!collapsed && isNarrowViewport);

    const openProfileMenu = useCallback(() => {
        const trigger = (showOverlay ? overlayFooterTriggerRef : baseFooterTriggerRef).current;
        trigger?.focus();
        trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }, [showOverlay]);

    const focusSearch = useCallback(() => {
        if (!collapsed || peeking) {
            searchInputRef?.current?.focus();
            return;
        }
        pendingSearchFocusRef.current = true;
        if (isNarrowViewport) {
            setPeeking(true);
            return;
        }
        suppressPeekUntilRef.current = Date.now() + HOVER_SUPPRESS_MS;
        expand();
    }, [collapsed, peeking, isNarrowViewport, expand, searchInputRef]);

    useEffect(() => {
        if (!pendingSearchFocusRef.current || (collapsed && !peeking)) return;
        pendingSearchFocusRef.current = false;
        searchInputRef?.current?.focus();
    }, [collapsed, peeking, searchInputRef]);

    useEffect(() => {
        setPeeking(false);
    }, [isNarrowViewport]);

    useImperativeHandle(ref, () => ({ toggle: handleToggle, openProfileMenu, focusSearch }), [
        handleToggle,
        openProfileMenu,
        focusSearch
    ]);

    const isRecentlyTimedSelected = selectedItem?.section === 'recently-timed';
    const isProjectsSelected = selectedItem?.section === 'projects';

    function handleProfileMenuOpenChange(open) {
        setMenuOpen(open);
        if (!open) setPeeking(false);
    }

    function handleExpand() {
        setPeeking(false);
        suppressPeekUntilRef.current = Date.now() + HOVER_SUPPRESS_MS;
        expand();
    }

    function handleCollapse() {
        setPeeking(false);
        suppressPeekUntilRef.current = Date.now() + HOVER_SUPPRESS_MS;
        collapse();
    }

    function handleRailHover() {
        if (Date.now() < suppressPeekUntilRef.current) return;
        setPeeking(true);
    }

    const showRailBase = collapsed || isNarrowViewport;

    function renderExpandedContent(triggerRef) {
        return (
            <>
                <SidebarBrandHeader
                    collapsed={false}
                    toggleLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    onToggle={
                        isNarrowViewport ? undefined : collapsed ? handleExpand : handleCollapse
                    }
                />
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

                <ScrollArea className="min-h-0 flex-1">
                    <div className="flex flex-col gap-6">
                        {!searchTerm && (
                            <RecentlyTimedSection
                                tasks={tasks}
                                selectedTaskId={
                                    isRecentlyTimedSelected ? selectedItem.taskId : null
                                }
                                trackedTaskId={trackedTaskId}
                                dailyMs={dailyMs}
                                onSelectTask={onSelectRecentlyTimedTask}
                                autoExpandProjectId={
                                    isRecentlyTimedSelected ? autoExpandProjectId : null
                                }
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
                </ScrollArea>

                <SidebarFooter
                    email={email}
                    name={name}
                    avatar={avatar}
                    dark={dark}
                    onToggleDark={onToggleDark}
                    onSignedOut={onSignedOut}
                    onProfileMenuOpenChange={handleProfileMenuOpenChange}
                    triggerRef={triggerRef}
                />
            </>
        );
    }

    function renderRailContent() {
        return (
            <>
                <div onMouseEnter={handleRailHover} className="flex min-h-0 flex-1 flex-col">
                    <SidebarBrandHeader collapsed onExpand={handleExpand} />

                    <div className="flex flex-1 flex-col items-center gap-2 py-3">
                        <button
                            type="button"
                            aria-label="Search projects and tasks"
                            onClick={handleExpand}
                            className="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-indigo-50 hover:text-foreground dark:hover:bg-indigo-400/20"
                        >
                            <Search className="size-4" />
                        </button>
                    </div>
                </div>

                <SidebarFooter
                    email={email}
                    name={name}
                    avatar={avatar}
                    dark={dark}
                    onToggleDark={onToggleDark}
                    onSignedOut={onSignedOut}
                    compact
                    triggerRef={baseFooterTriggerRef}
                />
            </>
        );
    }

    return (
        <div className="relative flex h-full shrink-0">
            <aside
                role="navigation"
                aria-label="Tasks"
                className={cn(
                    'flex h-full flex-col overflow-hidden border-r border-border bg-card transition-[width] duration-200 ease-in-out',
                    showRailBase ? RAIL_WIDTH_CLASS : EXPANDED_WIDTH_CLASS
                )}
            >
                {showRailBase ? renderRailContent() : renderExpandedContent(baseFooterTriggerRef)}
            </aside>

            {showOverlay && (
                <>
                    <div
                        aria-hidden="true"
                        onClick={() => !menuOpen && setPeeking(false)}
                        className="animate-in fade-in-0 fixed inset-0 z-10 bg-black/20 duration-150 ease-out"
                    />

                    <aside
                        role="navigation"
                        aria-label="Tasks"
                        onMouseLeave={() => !menuOpen && setPeeking(false)}
                        className={cn(
                            'animate-in fade-in-0 slide-in-from-left-2 absolute top-0 left-0 z-20 flex h-full flex-col overflow-hidden border-r border-border bg-card shadow-xl duration-150 ease-out',
                            EXPANDED_WIDTH_CLASS
                        )}
                    >
                        {renderExpandedContent(overlayFooterTriggerRef)}
                    </aside>
                </>
            )}
        </div>
    );
}
