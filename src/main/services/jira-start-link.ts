import { CLI_COMMAND, CLI_ERROR_CODE } from '@/contracts/cli';
import type { CliError, CliResponse } from '@/contracts/cli';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksError, TasksErrorCode } from '@/contracts/organizations';
import type { Outcome } from '@/main/types/global';

const START_LINK_PROTOCOL = 'chronos-app:';
const START_LINK_HOST = 'start-task';
const ORGANIZATION_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const TASK_ID_PATTERN = /^[1-9]\d{0,14}$/;

export interface StartLink {
    organization: string;
    taskId: number;
}

export type StartLinkErrorCode = CliError['code'] | TasksErrorCode;

export interface StartLinkDeps {
    bringAppToFront: () => void;
    isKnownOrganization: (slug: string) => boolean;
    listOrganizations: () => Promise<Outcome<unknown, TasksError>>;
    runCliCommand: (payload: unknown) => Promise<CliResponse>;
    showError: (code: StartLinkErrorCode) => Promise<void>;
}

export interface StartLinkReceiver {
    receive: (url: string) => boolean;
    ready: (deps: StartLinkDeps) => void;
}

export function parseStartLink(rawUrl: string): StartLink | null {
    let parsed: URL;

    try {
        parsed = new URL(rawUrl);
    } catch {
        return null;
    }

    if (parsed.protocol !== START_LINK_PROTOCOL || parsed.host !== START_LINK_HOST) {
        return null;
    }

    const organization = parsed.searchParams.get('org');
    const task = parsed.searchParams.get('task');

    if (
        organization === null ||
        task === null ||
        !ORGANIZATION_SLUG_PATTERN.test(organization) ||
        !TASK_ID_PATTERN.test(task)
    ) {
        return null;
    }

    return { organization, taskId: Number(task) };
}

export function findStartLink(argv: string[]): string | null {
    return argv.find((arg) => parseStartLink(arg) !== null) ?? null;
}

export function startLinkErrorKey(code: StartLinkErrorCode): string {
    switch (code) {
        case CLI_ERROR_CODE.SCREEN_RECORDING_REQUIRED:
            return 'Chronos needs Screen Recording permission to track time. Allow it, then click the link again.';
        case CLI_ERROR_CODE.SIGNED_OUT:
        case TASKS_ERROR_CODE.SESSION_EXPIRED:
            return 'You are not signed in to Chronos. Sign in, then click the link again.';
        case CLI_ERROR_CODE.NETWORK_ERROR:
            return 'Chronos could not reach the server. Try again.';
        case CLI_ERROR_CODE.FORBIDDEN:
        case CLI_ERROR_CODE.NO_ORGANIZATION:
            return 'You do not have access to that organization in Chronos.';
        case CLI_ERROR_CODE.TASK_NOT_FOUND:
            return 'This task is not in your Chronos task list. Check that you are a member of its project.';
        default:
            return 'Something went wrong. Try again.';
    }
}

async function fail(deps: StartLinkDeps, code: StartLinkErrorCode): Promise<void> {
    console.error('[start-link] failed', code);
    await deps.showError(code);
}

async function startTimer(deps: StartLinkDeps, link: StartLink): Promise<void> {
    deps.bringAppToFront();

    // The CLI resolves the organization slug against the member's organization list, so load it when the slug is new.
    if (!deps.isKnownOrganization(link.organization)) {
        const organizations = await deps.listOrganizations();

        if (!organizations.ok) {
            await fail(deps, organizations.error.code);

            return;
        }
    }

    const response = await deps.runCliCommand({
        command: CLI_COMMAND.START,
        organization: link.organization,
        task: String(link.taskId)
    });

    if (!response.ok) {
        await fail(deps, response.error.code);
    }
}

export function createStartLinkReceiver(): StartLinkReceiver {
    let deps: StartLinkDeps | null = null;
    let pending: StartLink | null = null;

    function run(link: StartLink): void {
        if (!deps) {
            pending = link;

            return;
        }

        startTimer(deps, link).catch((error: unknown) => {
            console.error('[start-link] failed', error);
        });
    }

    return {
        receive(url) {
            const link = parseStartLink(url);

            if (!link) {
                return false;
            }

            run(link);

            return true;
        },
        ready(readyDeps) {
            deps = readyDeps;

            if (pending) {
                const link = pending;

                pending = null;
                run(link);
            }
        }
    };
}
