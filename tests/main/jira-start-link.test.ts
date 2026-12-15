import { describe, expect, it } from 'vitest';
import { CLI_ERROR_CODE } from '@/contracts/cli';
import { TASKS_ERROR_CODE } from '@/contracts/organizations';
import { findStartLink, parseStartLink, startLinkErrorKey } from '@/main/services/jira-start-link';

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
        ['task too long', `chronos-app://start-task?org=acme&task=${'9'.repeat(19)}`],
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
        [CLI_ERROR_CODE.SIGNED_OUT, 'signed out'],
        [CLI_ERROR_CODE.NETWORK_ERROR, 'could not reach the server'],
        [CLI_ERROR_CODE.FORBIDDEN, 'do not have access'],
        [CLI_ERROR_CODE.TASK_NOT_FOUND, 'not in your Chronos task list'],
        [CLI_ERROR_CODE.UNKNOWN_ERROR, 'Something went wrong'],
        [TASKS_ERROR_CODE.SESSION_EXPIRED, 'signed out'],
        [TASKS_ERROR_CODE.NETWORK_ERROR, 'could not reach the server'],
        [TASKS_ERROR_CODE.UNKNOWN_ERROR, 'Something went wrong']
    ])('explains %s', (code, text) => {
        expect(startLinkErrorKey(code)).toContain(text);
    });
});
