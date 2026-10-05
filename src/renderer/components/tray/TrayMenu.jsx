import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { TRAY_STATUS } from '@/contracts/tray';
import { cn } from '@/renderer/lib/utils';
import TrayFlyout from './TrayFlyout';
import TrayFlyoutTrigger from './TrayFlyoutTrigger';
import TrayFooter from './TrayFooter';
import TrayHeader from './TrayHeader';
import TrayMenuItem from './TrayMenuItem';
import TrayRecentList from './TrayRecentList';

const ENABLED_ITEMS = '[role="menuitem"]:not([aria-disabled="true"])';
const CLOSED = { all: null, project: null };
const FLYOUT_ROW = 'h-6 rounded-[4px] py-0 text-sm leading-5 text-slate-600 dark:text-slate-300';

function offsetTop(element, container) {
    return element.getBoundingClientRect().top - container.getBoundingClientRect().top;
}

export default function TrayMenu({ state, actions, flyoutSide = 'right' }) {
    const rowRef = useRef(null);
    const menuRef = useRef(null);
    const reportedDepth = useRef(0);
    const [open, setOpen] = useState(CLOSED);
    const [cardHeight, setCardHeight] = useState(0);
    const selectedProject = state.projects.find((project) => project.id === open.project?.id);
    const depth = open.all ? (selectedProject ? 2 : 1) : 0;
    const openKey = flyoutSide === 'left' ? 'ArrowLeft' : 'ArrowRight';
    const closeKey = flyoutSide === 'left' ? 'ArrowRight' : 'ArrowLeft';
    const canPickTask =
        state.status !== TRAY_STATUS.IDLE && !state.tasksUnavailable && state.projects.length > 0;

    useEffect(() => {
        menuRef.current?.focus();
    }, []);

    useLayoutEffect(() => {
        setCardHeight(menuRef.current.offsetHeight);
    });

    useEffect(() => {
        if (reportedDepth.current === depth) return;

        reportedDepth.current = depth;
        actions.setFlyouts(depth);
    }, [depth]);

    function openAll(event) {
        const top = offsetTop(event.currentTarget, rowRef.current);

        setOpen((current) => (current.all ? current : { all: { top }, project: null }));
    }

    function openProject(project, event) {
        const top = offsetTop(event.currentTarget, rowRef.current);

        setOpen((current) =>
            current.project?.id === project.id
                ? current
                : { ...current, project: { id: project.id, top } }
        );
    }

    function closeOnOtherRows(event) {
        const item = event.target.closest('[role="menuitem"]');

        if (!open.all || !item || item.hasAttribute('data-flyout-trigger')) return;

        setOpen(CLOSED);
    }

    function focusIn(selector) {
        rowRef.current.querySelector(selector)?.focus();
    }

    function handleKeyDown(event) {
        const origin = rowRef.current.contains(document.activeElement)
            ? document.activeElement
            : event.target;
        const column = origin.closest('[data-menu-column]') ?? menuRef.current;
        const columnIndex = Number(column.dataset.menuColumn);

        if (event.key === openKey && origin.hasAttribute('data-flyout-trigger')) {
            event.preventDefault();
            flushSync(() => origin.click());
            focusIn(`[data-menu-column="${columnIndex + 1}"] ${ENABLED_ITEMS}`);
            return;
        }

        if (columnIndex > 0 && (event.key === closeKey || event.key === 'Escape')) {
            event.preventDefault();
            event.stopPropagation();

            if (columnIndex === 1) {
                flushSync(() => setOpen(CLOSED));
                focusIn('[data-flyout-trigger="all"]');
            } else {
                const projectId = open.project?.id;

                flushSync(() => setOpen((current) => ({ ...current, project: null })));
                focusIn(`[data-project-id="${projectId}"]`);
            }
            return;
        }

        const items = Array.from(column.querySelectorAll(ENABLED_ITEMS));
        const position = items.indexOf(origin);
        const targets = {
            ArrowDown: items[position + 1] ?? items[0],
            ArrowUp: position > 0 ? items[position - 1] : items.at(-1),
            Home: items[0],
            End: items.at(-1)
        };
        const target = targets[event.key];

        if (!target) return;

        event.preventDefault();
        target.focus();
    }

    return (
        <div
            ref={rowRef}
            onKeyDown={handleKeyDown}
            className={cn('flex items-start gap-1', flyoutSide === 'left' && 'flex-row-reverse')}
        >
            <div
                ref={menuRef}
                role="menu"
                aria-label="Chronos"
                data-menu-column="0"
                tabIndex={-1}
                onPointerOver={closeOnOtherRows}
                className="flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-popover text-popover-foreground shadow-popup outline-none dark:border-border"
            >
                {state.session && (
                    <TrayHeader
                        status={state.status}
                        session={state.session}
                        onPauseResume={actions.pauseResume}
                    />
                )}
                <div className="flex flex-col gap-4 px-3 py-4">
                    {state.status === TRAY_STATUS.IDLE ? (
                        <TrayMenuItem aria-disabled="true" className="text-muted-foreground">
                            No active session
                        </TrayMenuItem>
                    ) : (
                        <>
                            <TrayRecentList
                                recent={state.recent}
                                tasksUnavailable={state.tasksUnavailable}
                                onSelect={actions.switchTask}
                            />
                            {canPickTask && (
                                <TrayFlyoutTrigger
                                    kind="all"
                                    side={flyoutSide}
                                    expanded={open.all !== null}
                                    onClick={openAll}
                                    onPointerEnter={openAll}
                                    className={cn(
                                        FLYOUT_ROW,
                                        'font-medium text-foreground aria-expanded:bg-accent'
                                    )}
                                >
                                    <span className="min-w-0 flex-1 truncate">All tasks</span>
                                </TrayFlyoutTrigger>
                            )}
                        </>
                    )}
                    <TrayFooter signedIn={state.signedIn} actions={actions} />
                </div>
            </div>
            {open.all && (
                <TrayFlyout label="All tasks" column={1} top={open.all.top} limit={cardHeight}>
                    {state.projects.map((project) => (
                        <TrayFlyoutTrigger
                            key={project.id}
                            kind="project"
                            side={flyoutSide}
                            data-project-id={project.id}
                            expanded={selectedProject?.id === project.id}
                            onClick={(event) => openProject(project, event)}
                            onPointerEnter={(event) => openProject(project, event)}
                            className={cn(FLYOUT_ROW, 'aria-expanded:bg-accent')}
                        >
                            <span className="min-w-0 flex-1 truncate">{project.name}</span>
                        </TrayFlyoutTrigger>
                    ))}
                </TrayFlyout>
            )}
            {selectedProject && (
                <TrayFlyout
                    label={selectedProject.name}
                    column={2}
                    top={open.project.top}
                    limit={cardHeight}
                >
                    {selectedProject.tasks.map((task) => (
                        <TrayMenuItem
                            key={task.id}
                            aria-disabled={task.tracked || undefined}
                            aria-current={task.tracked ? 'true' : undefined}
                            onClick={
                                task.tracked
                                    ? undefined
                                    : () =>
                                          actions.switchTask({
                                              id: task.id,
                                              title: task.title,
                                              projectName: selectedProject.name
                                          })
                            }
                            className={cn(
                                FLYOUT_ROW,
                                task.tracked && 'font-medium text-foreground'
                            )}
                        >
                            <span className="min-w-0 flex-1 truncate">{task.title}</span>
                            {task.tracked && (
                                <Check aria-hidden="true" className="size-4 shrink-0" />
                            )}
                        </TrayMenuItem>
                    ))}
                </TrayFlyout>
            )}
        </div>
    );
}
