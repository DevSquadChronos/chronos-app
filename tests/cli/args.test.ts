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

    it('leaves the day to the app, which uses the profile timezone', () => {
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

    it('builds a manual entry', () => {
        expect(
            parseCliArgs([
                'add',
                '42',
                '--from',
                '09:00',
                '--to',
                '10:30',
                '--date',
                '2026-11-09',
                '--reason',
                'Forgot the timer',
                '--overwrite'
            ])
        ).toEqual({
            kind: 'request',
            request: {
                command: 'add',
                task: '42',
                date: '2026-11-09',
                from: '09:00',
                to: '10:30',
                reason: 'Forgot the timer',
                overwrite: true
            },
            json: false
        });
    });

    it('asks for the missing parts of a manual entry', () => {
        expect(parseCliArgs(['add', '42', '--from', '09:00'])).toEqual({
            kind: 'error',
            message: 'add needs --from and --to.'
        });
        expect(parseCliArgs(['add', '42', '--from', '09:00', '--to', '10:00'])).toEqual({
            kind: 'error',
            message: 'add needs --reason.'
        });
    });

    it('builds an edit with only the changed fields', () => {
        expect(
            parseCliArgs([
                'edit',
                '4821',
                '--to',
                '11:00',
                '--reason',
                'Ran over',
                '--date',
                '2026-11-09'
            ])
        ).toEqual({
            kind: 'request',
            request: {
                command: 'edit',
                entryId: 4821,
                date: '2026-11-09',
                to: '11:00',
                reason: 'Ran over',
                overwrite: false
            },
            json: false
        });
    });

    it('rejects an edit without a numeric id', () => {
        expect(parseCliArgs(['edit', 'abc', '--reason', 'x'])).toEqual({
            kind: 'error',
            message: 'edit needs an entry id.'
        });
    });

    it('rejects unknown commands and unknown flags', () => {
        expect(parseCliArgs(['launch'])).toEqual({
            kind: 'error',
            message: 'Unknown command "launch".'
        });
        expect(parseCliArgs(['status', '--nope'])).toMatchObject({ kind: 'error' });
    });

    it('accepts short clock times and 24:00 as the end of the day', () => {
        expect(
            parseCliArgs(['add', '42', '--from', '9:05', '--to', '24:00', '--reason', 'x'])
        ).toMatchObject({ kind: 'request', request: { from: '09:05', to: '24:00' } });
    });

    it('explains a bad clock time instead of a generic error', () => {
        const message = 'Use times like 09:30 for --from and --to (24:00 ends the day).';

        expect(
            parseCliArgs(['add', '42', '--from', '9h', '--to', '10:00', '--reason', 'x'])
        ).toEqual({
            kind: 'error',
            message
        });
        expect(
            parseCliArgs(['add', '42', '--from', '24:00', '--to', '10:00', '--reason', 'x'])
        ).toEqual({
            kind: 'error',
            message
        });
        expect(parseCliArgs(['edit', '7', '--to', '25:00', '--reason', 'x'])).toEqual({
            kind: 'error',
            message
        });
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
        expect(parseCliArgs(['start', '42', '--task', '43'])).toEqual({
            kind: 'error',
            message: 'start does not take --task.'
        });
    });

    it('accepts a copied #id for edit and nothing but digits', () => {
        expect(parseCliArgs(['edit', '#12', '--to', '10:00', '--reason', 'x'])).toMatchObject({
            kind: 'request',
            request: { entryId: 12 }
        });
        expect(parseCliArgs(['edit', '1e3', '--to', '10:00', '--reason', 'x'])).toEqual({
            kind: 'error',
            message: 'edit needs an entry id.'
        });
    });

    it('needs something to change on edit', () => {
        expect(parseCliArgs(['edit', '12', '--reason', 'x'])).toEqual({
            kind: 'error',
            message: 'edit needs at least one of --from, --to or --task.'
        });
    });

    it('explains empty, blank or too long values', () => {
        expect(
            parseCliArgs(['add', '42', '--from', '09:00', '--to', '10:00', '--reason', ' '])
        ).toEqual({
            kind: 'error',
            message: '--reason cannot be empty.'
        });
        expect(
            parseCliArgs([
                'add',
                '42',
                '--from',
                '09:00',
                '--to',
                '10:00',
                '--reason',
                'x'.repeat(501)
            ])
        ).toEqual({ kind: 'error', message: '--reason can be 500 characters at most.' });
        expect(parseCliArgs(['status', '--org', 'Acme'])).toEqual({
            kind: 'error',
            message: '--org must be the organization slug, for example "acme-inc".'
        });
    });

    it('points past-midnight entries at 24:00', () => {
        expect(
            parseCliArgs(['add', '42', '--from', '23:00', '--to', '01:00', '--reason', 'x'])
        ).toEqual({
            kind: 'error',
            message:
                '--to must be after --from on the same day. For time past midnight, end at 24:00 and add a second entry.'
        });
    });

    it('rejects ids too big to be exact, a day given twice and over-long organization slugs', () => {
        expect(
            parseCliArgs(['edit', '9007199254740993', '--to', '10:00', '--reason', 'x'])
        ).toEqual({
            kind: 'error',
            message: 'edit needs an entry id.'
        });
        expect(parseCliArgs(['entries', '2026-11-09', '--date', '2026-11-08'])).toEqual({
            kind: 'error',
            message:
                'Give the day once: either `entries 2026-11-09` or `entries --date 2026-11-09`.'
        });
        expect(parseCliArgs(['status', '--org', 'a'.repeat(65)])).toEqual({
            kind: 'error',
            message: '--org must be the organization slug, for example "acme-inc".'
        });
    });
});
