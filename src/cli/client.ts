import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CLI_SOCKET_FILE_NAME } from '@/contracts/cli';
import type { CliRequest, CliResponse } from '@/contracts/cli';

const RESPONSE_TIMEOUT_MS = 90_000;

const USER_DATA_FOLDERS = ['Chronos', 'chronos-app'];

export class AppNotRunningError extends Error {}

function socketCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
    if (env.CHRONOS_CLI_SOCKET) {
        return [env.CHRONOS_CLI_SOCKET];
    }

    const support = join(homedir(), 'Library', 'Application Support');

    return USER_DATA_FOLDERS.map((folder) => join(support, folder, CLI_SOCKET_FILE_NAME));
}

export function findSockets(candidates: string[] = socketCandidates()): string[] {
    return candidates.filter((candidate) => existsSync(candidate));
}

const UNREADABLE = 'Chronos sent an answer the CLI could not read. Update Chronos and try again.';

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function isCliResponse(value: unknown): value is CliResponse {
    if (!isObject(value) || typeof value.ok !== 'boolean') {
        return false;
    }

    return value.ok
        ? isObject(value.result) && typeof value.result.kind === 'string'
        : isObject(value.error) && typeof value.error.code === 'string';
}

const NO_ANSWER =
    'Chronos closed the connection before answering. Run `chronos status` to see whether it took effect.';

export function sendRequest(socketPath: string, request: CliRequest): Promise<CliResponse> {
    return new Promise((resolve, reject) => {
        const socket = connect(socketPath);
        let buffer = '';

        socket.setEncoding('utf8');
        socket.setTimeout(RESPONSE_TIMEOUT_MS, () => {
            socket.destroy();
            reject(
                new Error(
                    'Chronos did not answer in time. Run `chronos status` to see whether it took effect.'
                )
            );
        });

        socket.on('connect', () => socket.write(`${JSON.stringify(request)}\n`));
        socket.on('data', (chunk: string) => {
            buffer += chunk;
        });
        socket.on('end', () => {
            if (buffer.trim() === '') {
                reject(new Error(NO_ANSWER));

                return;
            }

            let parsed: unknown;

            try {
                parsed = JSON.parse(buffer.trim());
            } catch {
                reject(new Error(UNREADABLE));

                return;
            }

            if (isCliResponse(parsed)) {
                resolve(parsed);
            } else {
                reject(new Error(UNREADABLE));
            }
        });
        socket.on('error', (error: NodeJS.ErrnoException) => {
            if (
                error.code === 'ENOENT' ||
                error.code === 'ECONNREFUSED' ||
                error.code === 'ENOTSOCK'
            ) {
                reject(new AppNotRunningError());
            } else if (error.code === 'ECONNRESET' || error.code === 'EPIPE') {
                reject(new Error(NO_ANSWER));
            } else if (error.code === 'EACCES') {
                reject(new Error('This user cannot reach the Chronos app.'));
            } else if (error.code === 'EINVAL') {
                reject(
                    new Error('The CLI socket path is too long. Use a shorter CHRONOS_CLI_SOCKET.')
                );
            } else {
                reject(error);
            }
        });
    });
}
