import { Pin, Plus } from 'lucide-react';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import SectionHeading from './SectionHeading';

function NewTaskButton() {
    return (
        <button
            type="button"
            disabled
            className="flex shrink-0 items-center gap-1 text-xs font-semibold tracking-wide text-indigo-600 uppercase disabled:opacity-50 dark:text-indigo-300"
        >
            <Plus className="size-3" aria-hidden="true" />
            New task
        </button>
    );
}

export default function TodaySection() {
    const { taskList } = useTimerWorkspace();

    if (taskList.searchTerm) return null;

    return (
        <div className="flex flex-col gap-1 px-3 pb-3">
            <SectionHeading title="Today" action={<NewTaskButton />} />

            <div className="mx-1 mt-1 flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center dark:border-slate-600">
                <span className="flex size-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300">
                    <Pin className="size-4" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-100">
                    Pin an item to plan it
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pin or drag tasks here for the rest of today. You can start any task without
                    planning it.
                </p>
            </div>
        </div>
    );
}
