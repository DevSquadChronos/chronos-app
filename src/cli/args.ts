import { parseArgs } from 'node:util';
import { CLI_COMMAND, type CliRequest } from '@/contracts/cli';
import { isCalendarDate } from '@/helpers/zoned-time';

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
  add <task> --from HH:MM --to HH:MM --reason "…" [--date YYYY-MM-DD] [--overwrite]
  edit <entry-id> --reason "…" [--from HH:MM] [--to HH:MM] [--task <task>] [--date YYYY-MM-DD] [--overwrite]

Days and times use the timezone set in your Chronos profile. 24:00 ends a day.

Options
  --org <slug>                Organization (default: the one open in Chronos)
  --json                      Print the raw result as JSON
  -h, --help                  Show this help`;

const CLOCK = /^([01]?\d|2[0-3]):([0-5]\d)$/;

const ORGANIZATION = /^[a-z0-9][a-z0-9-]*$/;

const MAX_REASON_LENGTH = 500;

const MAX_TASK_LENGTH = 255;

export function normalizeClock(value: string, allowEndOfDay = false): string | null {
    if (allowEndOfDay && value.trim() === '24:00') return '24:00';

    const match = CLOCK.exec(value.trim());

    return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
}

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

const ENTRY_OPTIONS = ['date', 'from', 'to', 'reason', 'task', 'overwrite'] as const;

const ALLOWED_OPTIONS: Record<string, readonly string[]> = {
    [CLI_COMMAND.ENTRIES]: ['date'],
    [CLI_COMMAND.ADD]: ['date', 'from', 'to', 'reason', 'overwrite'],
    [CLI_COMMAND.EDIT]: ENTRY_OPTIONS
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
                date: { type: 'string' },
                from: { type: 'string' },
                to: { type: 'string' },
                reason: { type: 'string' },
                task: { type: 'string' },
                overwrite: { type: 'boolean', default: false }
            }
        });
    } catch (error) {
        return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
    }

    const { values, positionals } = parsed;
    const [command, ...rest] = positionals;
    const argument = rest.join(' ').trim();

    if (values.help || !command || command === 'help') return { kind: 'help' };

    const error = (message: string): ParsedArgs => ({ kind: 'error', message });
    const missing = (what: string): ParsedArgs => error(`${command} needs ${what}.`);
    const badClock = (): ParsedArgs =>
        error('Use times like 09:30 for --from and --to (24:00 ends the day).');

    const given = ENTRY_OPTIONS.filter((option) =>
        option === 'overwrite' ? values.overwrite : values[option] !== undefined
    );
    const allowed = ALLOWED_OPTIONS[command] ?? [];
    const unexpected = given.filter((option) => !allowed.includes(option));

    if (unexpected.length > 0) {
        return error(`${command} does not take --${unexpected.join(', --')}.`);
    }

    for (const option of ['org', 'date', 'from', 'to', 'reason', 'task'] as const) {
        if (values[option] !== undefined && values[option].trim() === '') {
            return error(`--${option} cannot be empty.`);
        }
    }

    if (values.org !== undefined && (!ORGANIZATION.test(values.org) || values.org.length > 64)) {
        return error('--org must be the organization slug, for example "acme-inc".');
    }

    if (values.reason !== undefined && values.reason.trim().length > MAX_REASON_LENGTH) {
        return error(`--reason can be ${MAX_REASON_LENGTH} characters at most.`);
    }

    if (argument.length > MAX_TASK_LENGTH || (values.task?.length ?? 0) > MAX_TASK_LENGTH) {
        return error(`A task can be ${MAX_TASK_LENGTH} characters at most.`);
    }

    const base = { ...(values.org ? { organization: values.org } : {}) };
    const done = (request: CliRequest): ParsedArgs => ({
        kind: 'request',
        request,
        json: values.json
    });

    if (NO_ARGUMENT_COMMANDS.has(command)) {
        if (argument) return error(`${command} does not take "${argument}".`);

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
        case CLI_COMMAND.ADD: {
            if (!argument) return missing('a task');
            if (!values.from || !values.to) return missing('--from and --to');
            if (!values.reason) return missing('--reason');

            const from = normalizeClock(values.from);
            const to = normalizeClock(values.to, true);

            if (!from || !to) return badClock();

            if (to <= from) {
                return error(
                    '--to must be after --from on the same day. For time past midnight, end at 24:00 and add a second entry.'
                );
            }

            return done({
                ...base,
                command,
                task: argument,
                ...(date ? { date } : {}),
                from,
                to,
                reason: values.reason.trim(),
                overwrite: values.overwrite
            });
        }
        case CLI_COMMAND.EDIT: {
            const id = argument.replace(/^#/, '');

            if (!/^\d+$/.test(id) || Number(id) <= 0 || !Number.isSafeInteger(Number(id))) {
                return missing('an entry id');
            }
            if (!values.reason) return missing('--reason');
            if (values.from === undefined && values.to === undefined && values.task === undefined) {
                return missing('at least one of --from, --to or --task');
            }

            const from = values.from === undefined ? undefined : normalizeClock(values.from);
            const to = values.to === undefined ? undefined : normalizeClock(values.to, true);

            if (from === null || to === null) return badClock();

            if (from && to && to <= from) {
                return error('--to must be after --from on the same day.');
            }

            return done({
                ...base,
                command,
                entryId: Number(id),
                ...(date ? { date } : {}),
                reason: values.reason.trim(),
                overwrite: values.overwrite,
                ...(values.task ? { task: values.task } : {}),
                ...(from ? { from } : {}),
                ...(to ? { to } : {})
            });
        }
        default:
            return error(`Unknown command "${command}".`);
    }
}
