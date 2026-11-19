import { useCallback, useEffect, useState } from 'react';
import useDayKey from '@/renderer/hooks/use-day-key';
import { RECENT_LIMIT, findSystemMessage, pickSystemMessage } from '@/renderer/lib/system-messages';

const STORAGE_KEY = 'chronos-system-message';

function readRecord() {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));

        if (!stored || typeof stored !== 'object') {
            return null;
        }

        const { day, hidden, currentId, recentIds } = stored;

        if (typeof day !== 'string' || typeof hidden !== 'boolean') {
            return null;
        }

        if (currentId !== null && !findSystemMessage(currentId)) {
            return null;
        }

        if (!Array.isArray(recentIds) || recentIds.length > RECENT_LIMIT) {
            return null;
        }

        if (!recentIds.every((id) => findSystemMessage(id))) {
            return null;
        }

        return { day, hidden, currentId, recentIds: [...new Set(recentIds)] };
    } catch {
        return null;
    }
}

function writeRecord(record) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
        console.warn('[system-message] could not save state');
    }
}

function withPick(record) {
    const { id } = pickSystemMessage({ now: new Date(), recentIds: record.recentIds });

    return {
        ...record,
        currentId: id,
        recentIds: [...record.recentIds.filter((recentId) => recentId !== id), id].slice(
            -RECENT_LIMIT
        )
    };
}

function freshDay(day, recentIds) {
    return withPick({ day, hidden: false, currentId: null, recentIds });
}

function resolveRecord(dayKey) {
    const stored = readRecord();

    if (!stored) {
        return freshDay(dayKey, []);
    }

    if (stored.day !== dayKey) {
        return freshDay(dayKey, stored.recentIds);
    }

    if (stored.hidden || stored.currentId) {
        return stored;
    }

    return withPick(stored);
}

export default function useSystemMessage() {
    const dayKey = useDayKey();
    const [record, setRecord] = useState(() => resolveRecord(dayKey));

    useEffect(() => {
        setRecord((previous) =>
            previous.day === dayKey ? previous : freshDay(dayKey, previous.recentIds)
        );
    }, [dayKey]);

    useEffect(() => {
        writeRecord(record);
    }, [record]);

    const next = useCallback(() => setRecord(withPick), []);
    const hide = useCallback(() => setRecord((previous) => ({ ...previous, hidden: true })), []);

    return {
        message: record.hidden ? null : (findSystemMessage(record.currentId) ?? null),
        next,
        hide
    };
}
