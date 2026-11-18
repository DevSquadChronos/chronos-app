import { chmodSync, statSync, unlinkSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { CLI_ERROR_CODE } from '@/contracts/cli';
import type { CliErrorCode, CliResponse } from '@/contracts/cli';
import {
    CLI_IDLE_TIMEOUT_MS,
    CLI_MAX_CONNECTIONS,
    CLI_MAX_REQUEST_BYTES,
    CLI_REQUEST_LINE_DEADLINE_MS
} from '@/main/constants/cli';

export type CliRequestHandler = (payload: unknown) => Promise<CliResponse>;

interface ServerOptions {
    idleTimeoutMs?: number;
    requestLineDeadlineMs?: number;
}

let server: Server | null = null;
let listeningPath: string | null = null;
let listeningInode: number | null = null;
let closing = false;

function reply(socket: Socket, response: CliResponse): void {
    if (socket.destroyed) {
        return;
    }

    socket.end(`${JSON.stringify(response)}\n`);
}

function failure(code: CliErrorCode, message: string): CliResponse {
    return { ok: false, error: { code, message } };
}

function handleConnection(
    socket: Socket,
    handle: CliRequestHandler,
    options: Required<ServerOptions>
): void {
    let buffer = '';
    let answered = false;
    const deadline = setTimeout(() => socket.destroy(), options.requestLineDeadlineMs);

    socket.setEncoding('utf8');
    socket.setTimeout(options.idleTimeoutMs, () => socket.destroy());
    socket.on('close', () => clearTimeout(deadline));

    socket.on('data', (chunk: string) => {
        if (answered) {
            return;
        }

        buffer += chunk;

        if (Buffer.byteLength(buffer) > CLI_MAX_REQUEST_BYTES) {
            answered = true;
            clearTimeout(deadline);
            reply(socket, failure(CLI_ERROR_CODE.BAD_REQUEST, 'Request too large.'));

            return;
        }

        const newline = buffer.indexOf('\n');

        if (newline === -1) {
            return;
        }

        answered = true;
        clearTimeout(deadline);
        socket.setTimeout(0);

        if (closing) {
            reply(
                socket,
                failure(CLI_ERROR_CODE.QUITTING, 'Chronos is quitting. Try again once it is open.')
            );

            return;
        }

        let payload: unknown;

        try {
            payload = JSON.parse(buffer.slice(0, newline));
        } catch {
            reply(socket, failure(CLI_ERROR_CODE.BAD_REQUEST, 'Invalid JSON.'));

            return;
        }

        void handle(payload).then(
            (response) => reply(socket, response),
            () => reply(socket, failure(CLI_ERROR_CODE.UNKNOWN_ERROR, 'Something went wrong.'))
        );
    });

    socket.on('end', () => {
        if (!answered) {
            socket.destroy();
        }
    });
    socket.on('error', () => socket.destroy());
}

function inodeOf(path: string): number | null {
    try {
        return statSync(path).ino;
    } catch {
        return null;
    }
}

function isAnswering(socketPath: string): Promise<boolean> {
    return new Promise((resolve) => {
        const probe = connect(socketPath);

        probe.once('connect', () => {
            probe.destroy();
            resolve(true);
        });
        probe.once('error', () => resolve(false));
    });
}

function listen(
    socketPath: string,
    handle: CliRequestHandler,
    options: Required<ServerOptions>
): void {
    try {
        if (inodeOf(socketPath) !== null) {
            unlinkSync(socketPath);
        }
    } catch (error) {
        console.error('[cli]', 'could not remove the old socket', error);
        server = null;

        return;
    }

    const created = createServer({ allowHalfOpen: true }, (socket) =>
        handleConnection(socket, handle, options)
    );

    created.maxConnections = CLI_MAX_CONNECTIONS;
    created.on('error', (error) => {
        console.error('[cli]', 'server error', error);

        if (!listeningPath) {
            server = null;
        }
    });
    created.listen(socketPath, () => {
        try {
            chmodSync(socketPath, 0o600);
        } catch (error) {
            console.error('[cli]', 'could not restrict the socket', error);
            created.close();
            server = null;

            return;
        }

        listeningPath = socketPath;
        listeningInode = inodeOf(socketPath);
    });

    server = created;
}

export async function startCliServer(
    socketPath: string,
    handle: CliRequestHandler,
    {
        idleTimeoutMs = CLI_IDLE_TIMEOUT_MS,
        requestLineDeadlineMs = CLI_REQUEST_LINE_DEADLINE_MS
    }: ServerOptions = {}
): Promise<boolean> {
    if (server) {
        return false;
    }

    closing = false;

    if (await isAnswering(socketPath)) {
        console.error('[cli]', 'another Chronos already serves the CLI; this one will not');

        return false;
    }

    if (closing || server) {
        return false;
    }

    listen(socketPath, handle, { idleTimeoutMs, requestLineDeadlineMs });

    return true;
}

export function stopCliServer(): void {
    closing = true;

    const path = listeningPath;
    const inode = listeningInode;

    server?.close();
    server = null;
    listeningPath = null;
    listeningInode = null;

    if (path && inode !== null && inodeOf(path) === inode) {
        try {
            unlinkSync(path);
        } catch (error) {
            console.error('[cli]', 'could not remove the socket', error);
        }
    }
}
