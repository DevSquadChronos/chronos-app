import { describe, expect, it } from 'vitest';
import { parseCliArgs } from '@/cli/args';

describe('cli args', () => {
    it('shows help with no command, help, or -h', () => {
        expect(parseCliArgs([])).toEqual({ kind: 'help' });
        expect(parseCliArgs(['help'])).toEqual({ kind: 'help' });
        expect(parseCliArgs(['status', '-h'])).toEqual({ kind: 'help' });
    });

    it('maps simple commands and the shared options', () => {
        expect(parseCliArgs(['stop', '--org', 'atlas-labs', '--json'])).toEqual({
            kind: 'request',
            request: { command: 'stop', organization: 'atlas-labs' },
            json: true
        });
    });

    it('joins the words of a task title', () => {
        expect(parseCliArgs(['start', 'Fix', 'login', 'bug'])).toEqual({
            kind: 'request',
            request: { command: 'start', task: 'Fix login bug' },
            json: false
        });
    });

    it('requires a task to start or switch', () => {
        expect(parseCliArgs(['switch'])).toEqual({
            kind: 'error',
            message: 'switch needs a task.'
        });
    });

    it('leaves the day to the app, which uses the Mac day like the timeline', () => {
        expect(parseCliArgs(['entries'])).toEqual({
            kind: 'request',
            request: { command: 'entries' },
            json: false
        });
        expect(parseCliArgs(['entries', '--date', '2026-11-09'])).toEqual({
            kind: 'request',
            request: { command: 'entries', date: '2026-11-09' },
            json: false
        });
    });

    it('rejects unknown commands and unknown flags', () => {
        expect(parseCliArgs(['launch'])).toEqual({
            kind: 'error',
            message: 'Unknown command "launch".'
        });
        expect(parseCliArgs(['status', '--nope'])).toMatchObject({ kind: 'error' });
    });

    it('takes the entries day as a word too, and checks it is a real date', () => {
        expect(parseCliArgs(['entries', '2026-11-09'])).toMatchObject({
            kind: 'request',
            request: { command: 'entries', date: '2026-11-09' }
        });
        expect(parseCliArgs(['entries', '2026-02-31'])).toEqual({
            kind: 'error',
            message: '"2026-02-31" is not a date. Use YYYY-MM-DD, for example 2026-11-09.'
        });
    });

    it('rejects extra words and options a command does not take', () => {
        expect(parseCliArgs(['stop', 'now'])).toEqual({
            kind: 'error',
            message: 'stop does not take "now".'
        });
        expect(parseCliArgs(['status', '--date', '2026-11-09'])).toEqual({
            kind: 'error',
            message: 'status does not take --date.'
        });
        expect(parseCliArgs(['start', '42', '--date', '2026-11-09'])).toEqual({
            kind: 'error',
            message: 'start does not take --date.'
        });
        expect(parseCliArgs(['add', '42', '--from', '09:00'])).toMatchObject({ kind: 'error' });
    });

    it('has no manual entry commands while the app has no time editing', () => {
        expect(parseCliArgs(['add', '42'])).toEqual({
            kind: 'error',
            message: 'Unknown command "add".'
        });
        expect(parseCliArgs(['edit', '12'])).toEqual({
            kind: 'error',
            message: 'Unknown command "edit".'
        });
    });

    it('explains empty values, bad organization slugs and a day given twice', () => {
        expect(parseCliArgs(['entries', '--date', ' '])).toEqual({
            kind: 'error',
            message: '--date cannot be empty.'
        });
        expect(parseCliArgs(['status', '--org', 'Acme'])).toEqual({
            kind: 'error',
            message: '--org must be the organization slug, for example "acme-inc".'
        });
        expect(parseCliArgs(['status', '--org', 'a'.repeat(65)])).toMatchObject({ kind: 'error' });
        expect(parseCliArgs(['entries', '2026-11-09', '--date', '2026-11-08'])).toEqual({
            kind: 'error',
            message:
                'Give the day once: either `entries 2026-11-09` or `entries --date 2026-11-09`.'
        });
    });
});
