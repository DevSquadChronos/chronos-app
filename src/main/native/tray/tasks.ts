import type { BrowserWindow } from 'electron';
import type { TasksError, WorkspaceTask } from '@/contracts/organizations';
import { withSession } from '@/main/ipc/with-session';
import { listOrganizationTasks } from '@/main/services/workspace';
import type { Outcome } from '@/main/types/global';

const CACHE_TTL_MS = 60_000;

type TaskListOutcome = Outcome<WorkspaceTask[], TasksError>;

let cached: { slug: string; tasks: WorkspaceTask[]; loadedAt: number } | null = null;
let inFlight: { slug: string; request: Promise<TaskListOutcome> } | null = null;

export async function loadTasks(
    getWindow: () => BrowserWindow | null,
    slug: string
): Promise<TaskListOutcome> {
    if (cached && cached.slug === slug && Date.now() - cached.loadedAt < CACHE_TTL_MS) {
        return { ok: true, value: cached.tasks };
    }

    if (inFlight && inFlight.slug === slug) {
        return inFlight.request;
    }

    const request = withSession(getWindow, (token) => listOrganizationTasks(token, slug)).then(
        (result) => {
            if (result.ok) {
                cached = { slug, tasks: result.value, loadedAt: Date.now() };
            }

            return result;
        }
    );

    inFlight = { slug, request };

    try {
        return await request;
    } finally {
        if (inFlight?.request === request) {
            inFlight = null;
        }
    }
}

export function clearTaskCache(): void {
    cached = null;
    inFlight = null;
}
