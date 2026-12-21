import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLI_COMMAND, CLI_ERROR_CODE } from '@/contracts/cli';
import type { CliResponse } from '@/contracts/cli';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import {
    createStartLinkReceiver,
    findStartLink,
    parseStartLink,
    startLinkErrorKey
} from '@/main/services/jira-start-link';
import type { StartLinkDeps } from '@/main/services/jira-start-link';

describe('parseStartLink', () => {
    it('returns the organization and task of a start link', () => {
        expect(parseStartLink('chronos-app://start-task?org=acme-co&task=231')).toEqual({
            organization: 'acme-co',
            taskId: 231
        });
    });

    it.each([
        ['another host', 'chronos-app://auth/callback?org=acme&task=1'],
        ['the old scheme', 'dtt-app://start-task?org=acme&task=1'],
        ['the bare start host', 'chronos-app://start?org=acme&task=1'],
        ['another protocol', 'https://start-task/?org=acme&task=1'],
        ['no organization', 'chronos-app://start-task?task=1'],
        ['no task', 'chronos-app://start-task?org=acme'],
        ['uppercase organization', 'chronos-app://start-task?org=Acme&task=1'],
        ['organization with a slash', 'chronos-app://start-task?org=a%2Fb&task=1'],
        ['organization too long', `chronos-app://start-task?org=${'a'.repeat(65)}&task=1`],
        ['task zero', 'chronos-app://start-task?org=acme&task=0'],
        ['task with extra text', 'chronos-app://start-task?org=acme&task=1x'],
        ['negative task', 'chronos-app://start-task?org=acme&task=-1'],
        [
            'task above the safe integer range',
            `chronos-app://start-task?org=acme&task=${'9'.repeat(16)}`
        ],
        ['not a url', 'not a url']
    ])('ignores %s', (_label, url) => {
        expect(parseStartLink(url)).toBeNull();
    });
});

describe('findStartLink', () => {
    it('picks the start link out of the process arguments', () => {
        expect(
            findStartLink([
                'Chronos',
                '--flag',
                'chronos-app://auth/callback',
                'chronos-app://start-task?org=acme&task=5'
            ])
        ).toBe('chronos-app://start-task?org=acme&task=5');
    });

    it('returns null when no argument is a start link', () => {
        expect(findStartLink(['Chronos', 'chronos-app://auth/callback?code=1'])).toBeNull();
    });
});

describe('startLinkErrorKey', () => {
    it.each([
        [CLI_ERROR_CODE.SCREEN_RECORDING_REQUIRED, 'Screen Recording'],
        [CLI_ERROR_CODE.SIGNED_OUT, 'not signed in'],
        [CLI_ERROR_CODE.NETWORK_ERROR, 'could not reach the server'],
        [CLI_ERROR_CODE.FORBIDDEN, 'do not have access'],
        [CLI_ERROR_CODE.TASK_NOT_FOUND, 'not in your Chronos task list'],
        [CLI_ERROR_CODE.UNKNOWN_ERROR, 'Something went wrong'],
        [TASKS_ERROR_CODE.SESSION_EXPIRED, 'not signed in'],
        [TASKS_ERROR_CODE.NETWORK_ERROR, 'could not reach the server'],
        [TASKS_ERROR_CODE.UNKNOWN_ERROR, 'Something went wrong']
    ])('explains %s', (code, text) => {
        expect(startLinkErrorKey(code)).toContain(text);
    });
});

const LINK = 'chronos-app://start-task?org=acme&task=5';

function startLinkDeps(overrides: Partial<StartLinkDeps> = {}): StartLinkDeps {
    return {
        bringAppToFront: vi.fn(),
        isKnownOrganization: vi.fn(() => true),
        listOrganizations: vi.fn(async () => ({ ok: true as const, value: [] })),
        runCliCommand: vi.fn(async (): Promise<CliResponse> => ({
            ok: true,
            result: { kind: 'tracking', tracking: null }
        })),
        showError: vi.fn(async () => {}),
        ...overrides
    };
}

describe('createStartLinkReceiver', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('ignores a url that is not a start link', () => {
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps();

        receiver.ready(deps);

        expect(receiver.receive('chronos-app://auth/callback?code=1')).toBe(false);
        expect(deps.bringAppToFront).not.toHaveBeenCalled();
    });

    it('holds a link received before the app is ready and starts it once ready', async () => {
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps();

        expect(receiver.receive(LINK)).toBe(true);
        expect(deps.runCliCommand).not.toHaveBeenCalled();

        receiver.ready(deps);

        await vi.waitFor(() =>
            expect(deps.runCliCommand).toHaveBeenCalledWith({
                command: CLI_COMMAND.START,
                organization: 'acme',
                task: '5'
            })
        );
        expect(deps.bringAppToFront).toHaveBeenCalled();
    });

    it('starts a known organization without asking the server for the organization list', async () => {
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps();

        receiver.ready(deps);
        receiver.receive(LINK);

        await vi.waitFor(() => expect(deps.runCliCommand).toHaveBeenCalled());
        expect(deps.listOrganizations).not.toHaveBeenCalled();
        expect(deps.showError).not.toHaveBeenCalled();
    });

    it('loads the organization list first for an organization it does not know yet', async () => {
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps({ isKnownOrganization: vi.fn(() => false) });

        receiver.ready(deps);
        receiver.receive(LINK);

        await vi.waitFor(() => expect(deps.runCliCommand).toHaveBeenCalled());
        expect(deps.listOrganizations).toHaveBeenCalledTimes(1);
    });

    it('explains a failure to load the organization list and starts nothing', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps({
            isKnownOrganization: vi.fn(() => false),
            listOrganizations: vi.fn(async () => ({
                ok: false as const,
                error: { code: TASKS_ERROR_CODE.NETWORK_ERROR, message: 'offline' }
            }))
        });

        receiver.ready(deps);
        receiver.receive(LINK);

        await vi.waitFor(() =>
            expect(deps.showError).toHaveBeenCalledWith(TASKS_ERROR_CODE.NETWORK_ERROR)
        );
        expect(deps.runCliCommand).not.toHaveBeenCalled();
    });

    it('explains a start the app refused', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps({
            runCliCommand: vi.fn(async (): Promise<CliResponse> => ({
                ok: false,
                error: { code: CLI_ERROR_CODE.TASK_NOT_FOUND, message: 'missing' }
            }))
        });

        receiver.ready(deps);
        receiver.receive(LINK);

        await vi.waitFor(() =>
            expect(deps.showError).toHaveBeenCalledWith(CLI_ERROR_CODE.TASK_NOT_FOUND)
        );
    });

    it('logs an unexpected error instead of leaving it unhandled', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const receiver = createStartLinkReceiver();
        const deps = startLinkDeps({
            runCliCommand: vi.fn(async () => {
                throw new Error('boom');
            })
        });

        receiver.ready(deps);
        receiver.receive(LINK);

        await vi.waitFor(() =>
            expect(consoleError).toHaveBeenCalledWith('[start-link] failed', expect.any(Error))
        );
    });
});
