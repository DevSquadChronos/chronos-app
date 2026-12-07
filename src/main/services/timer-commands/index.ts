import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksError } from '@/contracts/organizations';
import { TRACKING_STATUS } from '@/contracts/tracking';
import type { StartTrackingInput } from '@/contracts/tracking';
import {
    RETRY_DELAYS_MS,
    MAX_REMEMBERED_TIMER_COMMANDS,
    TIMER_COMMAND_REQUEST_TIMEOUT_MS
} from '@/main/constants/timer-commands';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { getPendingPrompt } from '@/main/services/idle';
import { getTracking } from '@/main/services/tracking';
import { listKnownOrganizationSlugs, listOrganizationTasks } from '@/main/services/workspace';
import type { Outcome } from '@/main/types/global';
import type {
    TimerCommand,
    TimerCommandDeps,
    TimerCommandOutcome
} from '@/main/types/timer-commands';
import { claimTimerCommand, completeTimerCommand, listPendingTimerCommands } from './api';

let deps: TimerCommandDeps | null = null;
let queue: Promise<void> = Promise.resolve();
const queued = new Set<string>();
const handled = new Set<string>();

function keyOf(command: TimerCommand): string {
    return `${command.organizationSlug}:${command.id}`;
}

function markHandled(key: string): void {
    handled.add(key);

    if (handled.size > MAX_REMEMBERED_TIMER_COMMANDS) {
        const oldest = handled.values().next().value;

        if (oldest !== undefined) {
            handled.delete(oldest);
        }
    }
}

function blocker(command: TimerCommand, active: TimerCommandDeps): TimerCommandOutcome | null {
    if (getPendingPrompt()) {
        return 'idle_prompt_open';
    }

    const current = getTracking();

    if (
        current?.status === TRACKING_STATUS.RUNNING &&
        current.organizationSlug !== command.organizationSlug
    ) {
        return 'other_organization';
    }

    if (command.action === 'start' && !active.canTrack()) {
        return 'screen_recording_required';
    }

    return null;
}

function pause(active: TimerCommandDeps): TimerCommandOutcome {
    if (getTracking()?.status !== TRACKING_STATUS.RUNNING) {
        return 'already_paused';
    }

    return active.pauseTrackedSession().ok ? 'paused' : 'failed';
}

async function start(
    active: TimerCommandDeps,
    command: TimerCommand,
    recheck: typeof blocker
): Promise<TimerCommandOutcome> {
    if (command.taskId === null) {
        return 'failed';
    }

    const tasks = await active.withSession((token) =>
        listOrganizationTasks(token, command.organizationSlug, TIMER_COMMAND_REQUEST_TIMEOUT_MS)
    );

    if (!tasks.ok) {
        return 'failed';
    }

    const task = tasks.value.find((candidate) => candidate.id === command.taskId);

    if (!task) {
        return 'unknown_task';
    }

    const blockedMeanwhile = recheck(command, active);

    if (blockedMeanwhile) {
        return blockedMeanwhile;
    }

    const current = getTracking();

    if (current?.taskId === task.id && current.organizationSlug === command.organizationSlug) {
        if (current.status === TRACKING_STATUS.RUNNING) {
            return 'already_running';
        }

        return active.resumeTrackedSession().ok ? 'started' : 'failed';
    }

    const input: StartTrackingInput = {
        organizationSlug: command.organizationSlug,
        taskId: task.id,
        taskTitle: task.title,
        projectName: task.project.name
    };

    const result = current ? active.switchTrackedTask(input) : active.startTrackedTask(input);

    return result.ok ? 'started' : 'failed';
}

async function perform(
    active: TimerCommandDeps,
    command: TimerCommand
): Promise<TimerCommandOutcome> {
    try {
        const blocked = blocker(command, active);

        if (blocked) {
            return blocked;
        }

        return command.action === 'pause' ? pause(active) : await start(active, command, blocker);
    } catch (error) {
        console.error(
            '[timer-commands] command',
            command.id,
            'failed',
            error instanceof Error ? error.message : 'unknown error'
        );

        return 'failed';
    }
}

async function withRetries<T>(
    send: () => Promise<Outcome<T, TasksError>>
): Promise<Outcome<T, TasksError>> {
    let result = await send();

    for (const delay of RETRY_DELAYS_MS) {
        if (result.ok || result.error.code !== TASKS_ERROR_CODE.NETWORK_ERROR) {
            return result;
        }

        await new Promise((resolve) => setTimeout(resolve, delay));
        result = await send();
    }

    return result;
}

async function report(
    active: TimerCommandDeps,
    command: TimerCommand,
    action: TimerCommand['action'],
    outcome: TimerCommandOutcome
): Promise<void> {
    const reported = await withRetries(() =>
        active.withSession((token) =>
            completeTimerCommand(token, command.organizationSlug, command.id, outcome)
        )
    );

    console.info(
        '[timer-commands]',
        action,
        outcome,
        reported.ok ? `report ${reported.value}` : 'not reported'
    );
}

function logFailure(command: TimerCommand, error: unknown): void {
    console.error(
        '[timer-commands] command',
        command.id,
        'failed',
        error instanceof Error ? error.message : 'unknown error'
    );
}

async function handle(
    active: TimerCommandDeps,
    command: TimerCommand
): Promise<{ reported: Promise<void> } | null> {
    const key = keyOf(command);

    if (handled.has(key)) {
        return null;
    }

    const claim = await withRetries(() =>
        active.withSession((token) =>
            claimTimerCommand(token, command.organizationSlug, command.id)
        )
    );

    if (!claim.ok) {
        console.warn('[timer-commands] could not claim command', command.id, claim.error.code);

        if (claim.error.code === TASKS_ERROR_CODE.FORBIDDEN) {
            markHandled(key);
        }

        return null;
    }

    markHandled(key);

    if (claim.value.kind === 'taken') {
        console.info('[timer-commands] command', command.id, 'was already handled');

        return null;
    }

    const stored = claim.value.command;
    const outcome = stored ? await perform(active, stored) : 'failed';

    return { reported: report(active, command, stored?.action ?? command.action, outcome) };
}

export function configureTimerCommands(next: TimerCommandDeps): void {
    deps = next;
}

export function runTimerCommand(command: TimerCommand): Promise<void> {
    const active = deps;
    const key = keyOf(command);

    if (!active || handled.has(key) || queued.has(key)) {
        return queue;
    }

    queued.add(key);

    const run = queue.then(() => handle(active, command));

    queue = run
        .then(
            () => undefined,
            () => undefined
        )
        .finally(() => queued.delete(key));

    return run.then((step) => step?.reported).catch((error: unknown) => logFailure(command, error));
}

export async function catchUpTimerCommands(): Promise<void> {
    const active = deps;

    if (!active) {
        return;
    }

    const activeSlug = getActiveOrganizationSlug();
    const organizations = new Set(listKnownOrganizationSlugs());

    if (activeSlug) {
        organizations.add(activeSlug);
    }

    const runs: Promise<void>[] = [];

    for (const organizationSlug of organizations) {
        try {
            const pending = await active.withSession((token) =>
                listPendingTimerCommands(token, organizationSlug)
            );

            for (const command of pending.ok ? pending.value : []) {
                runs.push(runTimerCommand(command));
            }
        } catch (error) {
            console.error(
                '[timer-commands] could not fetch missed commands for',
                organizationSlug,
                error instanceof Error ? error.message : 'unknown error'
            );
        }
    }

    await Promise.all(runs);
}

export function resetTimerCommands(): void {
    deps = null;
    queue = Promise.resolve();
    queued.clear();
    handled.clear();
}
