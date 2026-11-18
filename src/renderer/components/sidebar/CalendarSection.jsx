import { CalendarDays } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { CALENDAR_STATUS } from '@/renderer/hooks/use-calendar-events';
import RecentTaskRow from './RecentTaskRow';
import SectionHeading from './SectionHeading';

function EmptyBlock({ title, body, children }) {
    return (
        <div className="mx-1 mt-1 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-sidenav-field-border px-4 py-5 text-center">
            <span className="flex size-9 items-center justify-center rounded-full bg-white/[0.08] text-brand-thistle">
                <CalendarDays className="size-4" aria-hidden="true" />
            </span>
            <p className="text-sm font-bold text-sidenav-text">{title}</p>
            <p className="text-xs text-sidenav-text-faint">{body}</p>
            {children}
        </div>
    );
}

function ConnectButton({ onClick }) {
    const { t } = useTranslation();

    return (
        <button
            type="button"
            onClick={onClick}
            className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-brand-thistle transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-electric"
        >
            {t('sidebar.calendar.connect')}
        </button>
    );
}

function Body({ calendar }) {
    const { t } = useTranslation();
    const { status, hasEvents, openIntegrations } = calendar;

    if (status === CALENDAR_STATUS.NOT_CONNECTED) {
        return (
            <EmptyBlock
                title={t('sidebar.calendar.connectTitle')}
                body={t('sidebar.calendar.connectBody')}
            >
                <ConnectButton onClick={openIntegrations} />
            </EmptyBlock>
        );
    }

    if (status === CALENDAR_STATUS.ERROR) {
        return (
            <EmptyBlock
                title={t('sidebar.calendar.errorTitle')}
                body={t('sidebar.calendar.errorBody')}
            />
        );
    }

    if (status === CALENDAR_STATUS.READY && hasEvents) {
        return (
            <EmptyBlock
                title={t('sidebar.calendar.allCaughtUpTitle')}
                body={t('sidebar.calendar.allCaughtUpBody')}
            />
        );
    }

    if (status === CALENDAR_STATUS.READY) {
        return (
            <EmptyBlock
                title={t('sidebar.calendar.noEventsTitle')}
                body={t('sidebar.calendar.noEventsBody')}
            />
        );
    }

    return null;
}

export default function CalendarSection() {
    const { t } = useTranslation();
    const { taskList, taskSelection, todayPlan, calendar } = useTimerWorkspace();
    const { drag } = todayPlan;
    const { selectedItem } = taskSelection;
    const selectedRowId = selectedItem?.section === 'calendar' ? selectedItem.taskId : null;

    if (taskList.searchTerm && calendar.rows.length === 0) {
        return null;
    }

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading
                title={t('sidebar.sections.calendar')}
                meta={
                    <span className="text-brand-electric">
                        {t('sidebar.calendar.googleCalendar')}
                    </span>
                }
                rule
            />

            {calendar.rows.length === 0 ? (
                <Body calendar={calendar} />
            ) : (
                calendar.rows.map((row) => (
                    <RecentTaskRow
                        key={row.rowId}
                        task={row.task}
                        rowId={row.rowId}
                        selected={row.rowId === selectedRowId}
                        tracked={false}
                        timeLabel={row.timeLabel}
                        relativeDay={row.relativeDay}
                        draggable={drag.enabled}
                        dragging={drag.draggingTaskId === row.rowId}
                        onSelect={calendar.select}
                        onTogglePin={calendar.togglePin}
                        onDragStart={drag.startTask}
                        onDragEnd={drag.end}
                    />
                ))
            )}
        </div>
    );
}
