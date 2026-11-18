import { CLI_ERROR_CODE } from '@/contracts/cli';
import type { CliResponse } from '@/contracts/cli';
import { USAGE, parseCliArgs } from './args';
import { AppNotRunningError, findSockets, sendRequest } from './client';
import { formatError, formatResult } from './format';

export const EXIT = { OK: 0, APP: 1, USAGE: 2 } as const;

export const NOT_RUNNING_MESSAGE = "Chronos isn't running. Open it with: open -a Chronos";

const USAGE_ERRORS = new Set<string>([
    CLI_ERROR_CODE.BAD_REQUEST,
    CLI_ERROR_CODE.TASK_NOT_FOUND,
    CLI_ERROR_CODE.TASK_AMBIGUOUS
]);

interface Output {
    out: (text: string) => void;
    err: (text: string) => void;
}

export async function runCli(
    argv: string[],
    io: Output = {
        out: (text) => process.stdout.write(`${text}\n`),
        err: (text) => process.stderr.write(`${text}\n`)
    },
    send: typeof sendRequest = sendRequest,
    locate: typeof findSockets = findSockets
): Promise<number> {
    const parsed = parseCliArgs(argv);

    if (parsed.kind === 'help') {
        io.out(USAGE);

        return EXIT.OK;
    }

    if (parsed.kind === 'error') {
        io.err(`${parsed.message}\n\n${USAGE}`);

        return EXIT.USAGE;
    }

    let response: CliResponse | null = null;

    for (const socketPath of locate()) {
        try {
            response = await send(socketPath, parsed.request);
            break;
        } catch (error) {
            if (error instanceof AppNotRunningError) {
                continue;
            }

            io.err(error instanceof Error ? error.message : String(error));

            return EXIT.APP;
        }
    }

    if (!response) {
        io.err(NOT_RUNNING_MESSAGE);

        return EXIT.APP;
    }

    if (parsed.json) {
        (response.ok ? io.out : io.err)(JSON.stringify(response, null, 2));
    } else {
        try {
            if (response.ok) {
                io.out(formatResult(parsed.request.command, response.result));
            } else {
                io.err(formatError(response.error));
            }
        } catch {
            io.err('Chronos sent an answer the CLI could not read. Update Chronos and try again.');

            return EXIT.APP;
        }
    }

    if (response.ok) {
        return EXIT.OK;
    }

    return USAGE_ERRORS.has(response.error.code) ? EXIT.USAGE : EXIT.APP;
}
