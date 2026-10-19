import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/renderer/lib/utils';
import { ScrollArea } from '@/renderer/components/ui/scroll-area';
import useSidebarCollapse from '@/renderer/hooks/use-sidebar-collapse';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { dispatchMenuOpenKeydown } from '@/renderer/lib/synthetic-menu-open';
import SidebarBrandHeader from './SidebarBrandHeader';
import SidebarInfoHeader from './SidebarInfoHeader';
import OrganizationSwitcher from './OrganizationSwitcher';
import RecentlyTimedSection from './RecentlyTimedSection';
import TodaySection from './TodaySection';
import SidebarSearch from './SidebarSearch';
import SidebarTree from './SidebarTree';
import SidebarFooter from './SidebarFooter';
import NewTaskDialog from './NewTaskDialog';

const RAIL_WIDTH_CLASS = 'w-20';
const EXPANDED_WIDTH_CLASS = 'w-72 xl:w-80';
const HOVER_SUPPRESS_MS = 400;

export default function Sidebar({ ref }) {
    const { organizations, activeOrganizationId, setActiveOrganizationId } = useOrganizations();
    const { collapsed, collapse, expand, toggle, isNarrowViewport } = useSidebarCollapse();
    const { todayPlan } = useTimerWorkspace();
    const [peeking, setPeeking] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const baseFooterTriggerRef = useRef(null);
    const overlayFooterTriggerRef = useRef(null);
    const suppressPeekUntilRef = useRef(0);
    const pendingSearchFocusRef = useRef(false);
    const searchInputRef = useRef(null);

    function suppressHoverPeek() {
        setPeeking(false);
        suppressPeekUntilRef.current = Date.now() + HOVER_SUPPRESS_MS;
    }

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
        dispatchMenuOpenKeydown(trigger);
    }, [showOverlay]);

    const isSearchVisible = !collapsed || peeking;

    const focusSearch = useCallback(() => {
        if (isSearchVisible) {
            searchInputRef?.current?.focus();
            return;
        }
        pendingSearchFocusRef.current = true;
        if (isNarrowViewport) {
            setPeeking(true);
            return;
        }
        suppressHoverPeek();
        expand();
    }, [isSearchVisible, isNarrowViewport, expand, searchInputRef]);

    useEffect(() => {
        if (!pendingSearchFocusRef.current || !isSearchVisible) return;
        pendingSearchFocusRef.current = false;
        searchInputRef?.current?.focus();
    }, [isSearchVisible, searchInputRef]);

    useEffect(() => {
        setPeeking(false);
    }, [isNarrowViewport]);

    useImperativeHandle(ref, () => ({ toggle: handleToggle, openProfileMenu, focusSearch }), [
        handleToggle,
        openProfileMenu,
        focusSearch
    ]);

    function handleProfileMenuOpenChange(open) {
        setMenuOpen(open);
        if (!open) setPeeking(false);
    }

    function handleExpand() {
        suppressHoverPeek();
        expand();
    }

    function handleCollapse() {
        suppressHoverPeek();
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
                            onSelect={setActiveOrganizationId}
                        />
                    </div>
                )}

                <SidebarSearch ref={searchInputRef} />

                <ScrollArea className="min-h-0 flex-1">
                    <div ref={todayPlan.flipRef} className="flex flex-col gap-6">
                        <TodaySection />

                        <RecentlyTimedSection />

                        <SidebarTree />
                    </div>
                </ScrollArea>

                <SidebarFooter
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

                <SidebarFooter compact triggerRef={baseFooterTriggerRef} />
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

            <NewTaskDialog />
        </div>
    );
}
