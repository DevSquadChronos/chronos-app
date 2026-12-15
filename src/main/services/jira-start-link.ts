import { CLI_ERROR_CODE } from '@/contracts/cli';
import type { CliError } from '@/contracts/cli';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import type { TasksErrorCode } from '@/contracts/organizations';

const START_LINK_PROTOCOL = 'chronos-app:';
const START_LINK_HOST = 'start-task';
const ORGANIZATION_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const TASK_ID_PATTERN = /^[1-9]\d{0,17}$/;

export interface StartLink {
    organization: string;
    taskId: number;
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

export function startLinkErrorKey(code: CliError['code'] | TasksErrorCode): string {
    switch (code) {
        case CLI_ERROR_CODE.SCREEN_RECORDING_REQUIRED:
            return 'Chronos needs Screen Recording permission to track time. Allow it, then click the link again.';
        case CLI_ERROR_CODE.SIGNED_OUT:
        case TASKS_ERROR_CODE.SESSION_EXPIRED:
            return 'You are signed out of Chronos. Sign in, then click the link again.';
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
