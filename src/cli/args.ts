import { parseArgs } from 'node:util';
import { CLI_COMMAND } from '@/contracts/cli';
import type { CliRequest } from '@/contracts/cli';
import { isCalendarDate } from '@/helpers/calendar';

export const USAGE = `Usage: chronos <command> [options]

Tracking
  status                      What is running now, and today's total
  tasks [search]              Tasks you can track (id, Jira key, project, title)
  start <task>                Start a task (id, Jira key or title); stops the current one
  switch <task>               Switch to another task
  pause | resume | stop       Same as the tray

Hours and entries
  hours                       Today, this week and this month, with activity
  entries [YYYY-MM-DD]        Your entries for a day (default: today)

Days follow your Mac's timezone, like the app.

Options
  --org <slug>                Organization (default: the one open in Chronos)
  --json                      Print the raw result as JSON
  -h, --help                  Show this help`;

const ORGANIZATION = /^[a-z0-9][a-z0-9-]*$/;

const MAX_TASK_LENGTH = 255;

export type ParsedArgs =
    | { kind: 'help' }
    | { kind: 'error'; message: string }
    | { kind: 'request'; request: CliRequest; json: boolean };

const NO_ARGUMENT_COMMANDS = new Set<string>([
    CLI_COMMAND.STATUS,
    CLI_COMMAND.STOP,
    CLI_COMMAND.PAUSE,
    CLI_COMMAND.RESUME,
    CLI_COMMAND.HOURS
]);

const ENTRY_OPTIONS = ['date'] as const;

const ALLOWED_OPTIONS: Record<string, readonly string[]> = {
    [CLI_COMMAND.ENTRIES]: ['date']
};

export function parseCliArgs(argv: string[]): ParsedArgs {
    let parsed;

    try {
        parsed = parseArgs({
            args: argv,
            allowPositionals: true,
            strict: true,
            options: {
                org: { type: 'string' },
                json: { type: 'boolean', default: false },
                help: { type: 'boolean', short: 'h', default: false },
                date: { type: 'string' }
            }
        });
    } catch (error) {
        return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
    }

    const { values, positionals } = parsed;
    const [command, ...rest] = positionals;
    const argument = rest.join(' ').trim();

    if (values.help || !command || command === 'help') {
        return { kind: 'help' };
    }

    const error = (message: string): ParsedArgs => ({ kind: 'error', message });
    const missing = (what: string): ParsedArgs => error(`${command} needs ${what}.`);

    const given = ENTRY_OPTIONS.filter((option) => values[option] !== undefined);
    const allowed = ALLOWED_OPTIONS[command] ?? [];
    const unexpected = given.filter((option) => !allowed.includes(option));

    if (unexpected.length > 0) {
        return error(`${command} does not take --${unexpected.join(', --')}.`);
    }

    for (const option of ['org', 'date'] as const) {
        if (values[option] !== undefined && values[option].trim() === '') {
            return error(`--${option} cannot be empty.`);
        }
    }

    if (values.org !== undefined && (!ORGANIZATION.test(values.org) || values.org.length > 64)) {
        return error('--org must be the organization slug, for example "acme-inc".');
    }

    if (argument.length > MAX_TASK_LENGTH) {
        return error(`A task can be ${MAX_TASK_LENGTH} characters at most.`);
    }

    const base = { ...(values.org ? { organization: values.org } : {}) };
    const done = (request: CliRequest): ParsedArgs => ({
        kind: 'request',
        request,
        json: values.json
    });

    if (NO_ARGUMENT_COMMANDS.has(command)) {
        if (argument) {
            return error(`${command} does not take "${argument}".`);
        }

        return done({ ...base, command } as CliRequest);
    }

    if (command === CLI_COMMAND.ENTRIES && argument && values.date !== undefined) {
        return error(
            'Give the day once: either `entries 2026-11-09` or `entries --date 2026-11-09`.'
        );
    }

    const date = command === CLI_COMMAND.ENTRIES && argument ? argument : values.date;

    if (date !== undefined && !isCalendarDate(date)) {
        return error(`"${date}" is not a date. Use YYYY-MM-DD, for example 2026-11-09.`);
    }

    switch (command) {
        case CLI_COMMAND.TASKS:
            return done({ ...base, command, ...(argument ? { search: argument } : {}) });
        case CLI_COMMAND.START:
        case CLI_COMMAND.SWITCH:
            return argument ? done({ ...base, command, task: argument }) : missing('a task');
        case CLI_COMMAND.ENTRIES:
            return done({ ...base, command, ...(date ? { date } : {}) });
        default:
            return error(`Unknown command "${command}".`);
    }
}
