import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CALENDAR_ERROR_CODE } from '@/contracts/calendar';
import { formatClock, formatEventDay, localDayKey } from '@/helpers/relative-day';
import useCalendarEvents from '@/renderer/hooks/use-calendar-events';

const CALENDAR_PROJECT_NAME = 'Google Calendar';
export const CALENDAR_ROW_PREFIX = 'calendar:';

const START_FAILED = "Couldn't start the timer. Try again.";
const PIN_FAILED = "Couldn't update your plan. Try again.";

function toRow(event, t) {
    const rowId = `${CALENDAR_ROW_PREFIX}${event.id}`;

    return {
        event,
        rowId,
        task: {
            id: rowId,
            title: event.name,
            jiraKey: null,
            project: { name: CALENDAR_PROJECT_NAME }
        },
        timeLabel: `${formatClock(event.startsAt)} – ${formatClock(event.endsAt)}`,
        relativeDay: formatEventDay(event.startsAt, t)
    };
}

export default function useCalendarPlan({
    organizationSlug,
    dayKey,
    tasks,
    isPinned,
    dailyMs,
    trackedTaskId,
    searchTerm,
    addTask,
    selectTask,
    togglePin,
    pinInToday,
    notify
}) {
    const { t } = useTranslation();
    const { status, events, reload } = useCalendarEvents(dayKey);
    const slugRef = useRef(organizationSlug);
    const inFlightRef = useRef(new Map());

    useEffect(() => {
        slugRef.current = organizationSlug;
        inFlightRef.current = new Map();
    }, [organizationSlug]);

    const allRows = useMemo(() => events.map((event) => toRow(event, t)), [events, t]);

    const taskByEventId = useMemo(
        () =>
            new Map(
                tasks
                    .filter((task) => task.calendarEventId)
                    .map((task) => [task.calendarEventId, task])
            ),
        [tasks]
    );

    const trackedToday = (task) =>
        task.id === trackedTaskId ||
        (dailyMs[task.id] ?? 0) > 0 ||
        (task.lastTrackedAt !== null && localDayKey(task.lastTrackedAt) === dayKey);

    const term = searchTerm.toLowerCase();
    const rows = allRows.filter((row) => {
        const task = taskByEventId.get(row.event.id);

        if (term) {
            return row.event.name.toLowerCase().includes(term) && !(task && isPinned(task.id));
        }

        return !task || (!isPinned(task.id) && !trackedToday(task));
    });

    const resolveTask = useCallback(
        (event) => {
            const existing = taskByEventId.get(event.id);

            if (existing) {
                return Promise.resolve({ task: existing });
            }

            const pending = inFlightRef.current;
            const inFlight = pending.get(event.id);

            if (inFlight) {
                return inFlight;
            }

            const slug = slugRef.current;
            const request = Promise.resolve(window.api?.calendar?.createEventTask?.(slug, event.id))
                .catch(() => null)
                .then((result) => {
                    pending.delete(event.id);

                    if (slugRef.current !== slug) {
                        return { stale: true };
                    }

                    if (result?.error?.code === CALENDAR_ERROR_CODE.NOT_CONNECTED) {
                        reload();
                    }

                    if (!result?.ok) {
                        return { task: null };
                    }

                    addTask(result.task);

                    return { task: result.task };
                });

            pending.set(event.id, request);

            return request;
        },
        [taskByEventId, addTask, reload]
    );

    const resolveRow = useCallback(
        async (rowId, failureNotice) => {
            const row = allRows.find((candidate) => candidate.rowId === rowId);

            if (!row) {
                return null;
            }

            const { task = null, stale = false } = await resolveTask(row.event);

            if (!task && !stale) {
                notify(t(failureNotice), 'neutral');
            }

            return task;
        },
        [allRows, resolveTask, notify, t]
    );

    const select = useCallback(
        async (rowTask) => {
            const task = await resolveRow(rowTask.id, START_FAILED);

            if (task) {
                selectTask('recently-timed', task);
            }
        },
        [resolveRow, selectTask]
    );

    const pin = useCallback(
        async (rowTask) => {
            const task = await resolveRow(rowTask.id, PIN_FAILED);

            if (task) {
                togglePin(task);
            }
        },
        [resolveRow, togglePin]
    );

    const pinAt = useCallback(
        async (rowId, target) => {
            const task = await resolveRow(rowId, PIN_FAILED);

            if (task) {
                pinInToday(task.id, target);
            }
        },
        [resolveRow, pinInToday]
    );

    const openIntegrations = useCallback(() => {
        if (organizationSlug) {
            void window.api?.webApp?.openIntegrations?.(organizationSlug);
        }
    }, [organizationSlug]);

    return {
        status,
        rows,
        hasEvents: events.length > 0,
        select,
        togglePin: pin,
        pinAt,
        openIntegrations
    };
}
