import { Search } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollArea } from '@/renderer/components/ui/scroll-area';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useSidebarCollapse from '@/renderer/hooks/use-sidebar-collapse';
import { dispatchMenuOpenKeydown } from '@/renderer/lib/synthetic-menu-open';
import { cn } from '@/renderer/lib/utils';
import CalendarSection from './CalendarSection';
import NewTaskDialog from './NewTaskDialog';
import OrganizationSwitcher from './OrganizationSwitcher';
import RecentlyTimedSection from './RecentlyTimedSection';
import SidebarBrandHeader from './SidebarBrandHeader';
import SidebarFooter from './SidebarFooter';
import SidebarSearch from './SidebarSearch';
import SidebarTree from './SidebarTree';
import TodaySection from './TodaySection';

const RAIL_WIDTH_CLASS = 'w-20';
const EXPANDED_WIDTH_CLASS = 'w-80 xl:w-[340px]';
const HOVER_SUPPRESS_MS = 400;
const PANEL_CLASSES =
    'dark flex h-full flex-col overflow-hidden rounded-[20px] border border-sidenav-border bg-sidenav text-sidenav-text';

export default function Sidebar({ ref }) {
    const { t } = useTranslation();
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
        if (!pendingSearchFocusRef.current || !isSearchVisible) {
            return;
        }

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

        if (!open) {
            setPeeking(false);
        }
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
        if (Date.now() < suppressPeekUntilRef.current) {
            return;
        }

        setPeeking(true);
    }

    const showRailBase = collapsed || isNarrowViewport;

    function renderExpandedContent(triggerRef) {
        return (
            <>
                <SidebarBrandHeader
                    collapsed={false}
                    toggleLabel={
                        collapsed ? t('sidebar.toggle.expand') : t('sidebar.toggle.collapse')
                    }
                    onToggle={
                        isNarrowViewport ? undefined : collapsed ? handleExpand : handleCollapse
                    }
                />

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

                        <CalendarSection />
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
                            aria-label={t('sidebar.search.ariaLabel')}
                            onClick={handleExpand}
                            className="flex size-10 items-center justify-center rounded-full text-sidenav-icon transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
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
        <div className="relative flex h-full shrink-0 py-3 pl-3">
            <aside
                role="navigation"
                aria-label={t('sidebar.nav.ariaLabel')}
                className={cn(
                    PANEL_CLASSES,
                    'transition-[width] duration-200 ease-in-out',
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
                        className="animate-in fade-in-0 fixed inset-0 z-10 bg-brand-oxford/40 duration-150 ease-out"
                    />

                    <aside
                        role="navigation"
                        aria-label={t('sidebar.nav.ariaLabel')}
                        onMouseLeave={() => !menuOpen && setPeeking(false)}
                        className={cn(
                            PANEL_CLASSES,
                            'animate-in fade-in-0 slide-in-from-left-2 absolute top-3 bottom-3 left-3 z-20 h-auto shadow-xl duration-150 ease-out',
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
