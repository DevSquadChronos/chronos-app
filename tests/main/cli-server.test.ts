import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CliResponse } from '@/contracts/cli';
import { CLI_MAX_REQUEST_BYTES } from '@/main/constants/cli';
import { startCliServer, stopCliServer } from '@/main/services/cli/server';

let dir: string;
let socketPath: string;

const OK: CliResponse = { ok: true, result: { kind: 'tasks', tasks: [] } };

function ask(raw: string, path = socketPath): Promise<CliResponse> {
    return new Promise((resolve, reject) => {
        const socket = connect(path);
        let buffer = '';

        socket.setEncoding('utf8');
        socket.on('connect', () => socket.write(raw));
        socket.on('data', (chunk: string) => {
            buffer += chunk;
        });
        socket.on('end', () => resolve(JSON.parse(buffer)));
        socket.on('error', reject);
    });
}

async function listening(path = socketPath): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        try {
            if ((statSync(path).mode & 0o777) === 0o600) {
                return;
            }
        } catch {}

        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`the CLI server never listened on ${path}`);
}

function closedWithin(ms: number, raw: string): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = connect(socketPath);
        const timer = setTimeout(() => {
            socket.destroy();
            resolve(false);
        }, ms);

        socket.on('connect', () => socket.write(raw));
        socket.on('close', () => {
            clearTimeout(timer);
            resolve(true);
        });
        socket.on('error', () => {});
    });
}

describe('cli server', () => {
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'chronos-cli-'));
        socketPath = join(dir, 'cli.sock');
    });

    afterEach(() => {
        stopCliServer();
        rmSync(dir, { recursive: true, force: true });
    });

    it('answers one JSON request per connection on an owner-only socket', async () => {
        const handle = vi.fn(async () => OK);

        await expect(startCliServer(socketPath, handle)).resolves.toBe(true);
        await listening();

        expect(statSync(socketPath).mode & 0o777).toBe(0o600);
        await expect(ask('{"command":"tasks"}\n')).resolves.toEqual(OK);
        expect(handle).toHaveBeenCalledWith({ command: 'tasks' });
    });

    it('rejects malformed JSON and oversized requests without calling the handler', async () => {
        const handle = vi.fn();

        await startCliServer(socketPath, handle);
        await listening();

        await expect(ask('not json\n')).resolves.toEqual({
            ok: false,
            error: { code: 'bad_request', message: 'Invalid JSON.' }
        });
        await expect(ask('x'.repeat(CLI_MAX_REQUEST_BYTES + 10))).resolves.toEqual({
            ok: false,
            error: { code: 'bad_request', message: 'Request too large.' }
        });
        expect(handle).not.toHaveBeenCalled();
    });

    it('turns a handler crash into an unknown error', async () => {
        await startCliServer(socketPath, async () => {
            throw new Error('boom');
        });
        await listening();

        await expect(ask('{"command":"status"}\n')).resolves.toEqual({
            ok: false,
            error: { code: 'unknown_error', message: 'Something went wrong.' }
        });
    });

    it('waits for a slow command once the request line has arrived', async () => {
        await startCliServer(
            socketPath,
            () => new Promise((resolve) => setTimeout(() => resolve(OK), 150)),
            { idleTimeoutMs: 30 }
        );
        await listening();

        await expect(ask('{"command":"tasks"}\n')).resolves.toEqual(OK);
    });

    it('drops a client that goes quiet before finishing its request', async () => {
        const handle = vi.fn();

        await startCliServer(socketPath, handle, { idleTimeoutMs: 30 });
        await listening();

        await expect(closedWithin(1000, '{"command":')).resolves.toBe(true);
        expect(handle).not.toHaveBeenCalled();
    });

    it('drops a client that trickles bytes past the request deadline', async () => {
        const handle = vi.fn();

        await startCliServer(socketPath, handle, {
            idleTimeoutMs: 1000,
            requestLineDeadlineMs: 60
        });
        await listening();

        const closed = new Promise<boolean>((resolve) => {
            const socket = connect(socketPath);
            const drip = setInterval(() => socket.write(' '), 20);
            const timer = setTimeout(() => {
                clearInterval(drip);
                socket.destroy();
                resolve(false);
            }, 1000);

            socket.on('close', () => {
                clearInterval(drip);
                clearTimeout(timer);
                resolve(true);
            });
            socket.on('error', () => {});
        });

        await expect(closed).resolves.toBe(true);
        expect(handle).not.toHaveBeenCalled();
    });

    it('replaces a stale socket file left by a crash and removes its own on stop', async () => {
        writeFileSync(socketPath, '');

        await expect(startCliServer(socketPath, async () => OK)).resolves.toBe(true);
        await listening();
        await expect(ask('{"command":"tasks"}\n')).resolves.toEqual(OK);

        stopCliServer();

        expect(() => statSync(socketPath)).toThrow();
    });

    it('leaves a socket another running Chronos is serving alone', async () => {
        const other: Server = createServer((socket) =>
            socket.on('data', () => socket.end(`${JSON.stringify(OK)}\n`))
        );

        await new Promise<void>((resolve) => other.listen(socketPath, resolve));

        try {
            await expect(startCliServer(socketPath, vi.fn())).resolves.toBe(false);

            stopCliServer();

            await expect(ask('{"command":"tasks"}\n')).resolves.toEqual(OK);
        } finally {
            await new Promise<void>((resolve) => other.close(() => resolve()));
        }
    });

    it('refuses new requests while quitting', async () => {
        const handle = vi.fn(async () => OK);

        await startCliServer(socketPath, handle);
        await listening();

        const socket = connect(socketPath);
        const answer = new Promise<CliResponse>((resolve) => {
            let buffer = '';

            socket.setEncoding('utf8');
            socket.on('data', (chunk: string) => {
                buffer += chunk;
            });
            socket.on('end', () => resolve(JSON.parse(buffer)));
        });

        await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
        stopCliServer();
        socket.write('{"command":"tasks"}\n');

        await expect(answer).resolves.toMatchObject({ ok: false, error: { code: 'quitting' } });
        expect(handle).not.toHaveBeenCalled();
    });

    it('frees the connection right away when a client hangs up before sending a request', async () => {
        const handle = vi.fn(async () => OK);

        await startCliServer(socketPath, handle, { idleTimeoutMs: 10_000 });
        await listening();

        await Promise.all(
            Array.from(
                { length: 8 },
                () =>
                    new Promise<void>((resolve) => {
                        const socket = connect(socketPath);

                        socket.on('connect', () => socket.end());
                        socket.on('close', () => resolve());
                        socket.on('error', () => resolve());
                    })
            )
        );

        await expect(ask('{"command":"tasks"}\n')).resolves.toEqual(OK);
    });

    it('does not start listening when quit begins while it is still checking the socket', async () => {
        const pending = startCliServer(socketPath, vi.fn());

        stopCliServer();

        await expect(pending).resolves.toBe(false);
        expect(() => statSync(socketPath)).toThrow();
    });
});
