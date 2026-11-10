import { describe, expect, it, vi } from 'vitest';
import { EXIT, NOT_RUNNING_MESSAGE, runCli } from '@/cli/run';
import { AppNotRunningError, isCliResponse } from '@/cli/client';
import type { CliResponse } from '@/contracts/cli';

function io() {
    const out: string[] = [];
    const err: string[] = [];

    return {
        out,
        err,
        sink: { out: (text: string) => out.push(text), err: (text: string) => err.push(text) }
    };
}

describe('cli run', () => {
    it('says how to open Chronos when no socket exists', async () => {
        const { err, sink } = io();

        await expect(runCli(['status'], sink, vi.fn(), () => [])).resolves.toBe(EXIT.APP);
        expect(err).toEqual([NOT_RUNNING_MESSAGE]);
    });

    it('says the same when the socket is left over but nobody listens', async () => {
        const { err, sink } = io();
        const send = vi.fn().mockRejectedValue(new AppNotRunningError());

        await expect(runCli(['status'], sink, send, () => ['/tmp/cli.sock'])).resolves.toBe(
            EXIT.APP
        );
        expect(err).toEqual([NOT_RUNNING_MESSAGE]);
    });

    it('prints the formatted result and exits 0', async () => {
        const { out, sink } = io();
        const response: CliResponse = { ok: true, result: { kind: 'tasks', tasks: [] } };

        await expect(
            runCli(['tasks'], sink, vi.fn().mockResolvedValue(response), () => ['/s'])
        ).resolves.toBe(EXIT.OK);
        expect(out).toEqual(['No tasks found.']);
    });

    it('prints raw JSON with --json', async () => {
        const { out, sink } = io();
        const response: CliResponse = { ok: true, result: { kind: 'tasks', tasks: [] } };

        await runCli(['tasks', '--json'], sink, vi.fn().mockResolvedValue(response), () => ['/s']);

        expect(JSON.parse(out[0])).toEqual(response);
    });

    it('exits 2 for usage and validation problems, 1 for app problems', async () => {
        const { sink } = io();
        const validation: CliResponse = {
            ok: false,
            error: { code: 'validation_failed', message: 'No.' }
        };
        const signedOut: CliResponse = {
            ok: false,
            error: { code: 'signed_out', message: 'Out.' }
        };

        await expect(runCli(['launch'], sink, vi.fn(), () => ['/s'])).resolves.toBe(EXIT.USAGE);
        await expect(
            runCli(
                ['add', '1', '--from', '09:00', '--to', '10:00', '--reason', 'x'],
                sink,
                vi.fn().mockResolvedValue(validation),
                () => '/s'
            )
        ).resolves.toBe(EXIT.USAGE);
        await expect(
            runCli(['status'], sink, vi.fn().mockResolvedValue(signedOut), () => ['/s'])
        ).resolves.toBe(EXIT.APP);
    });

    it('moves on to the next socket when the first one is left over from a crash', async () => {
        const { out, sink } = io();
        const response: CliResponse = { ok: true, result: { kind: 'tasks', tasks: [] } };
        const send = vi
            .fn()
            .mockRejectedValueOnce(new AppNotRunningError())
            .mockResolvedValueOnce(response);

        await expect(runCli(['tasks'], sink, send, () => ['/stale', '/live'])).resolves.toBe(
            EXIT.OK
        );
        expect(send.mock.calls.map(([path]) => path)).toEqual(['/stale', '/live']);
        expect(out).toEqual(['No tasks found.']);
    });

    it('prints a plain message for other connection problems', async () => {
        const { err, sink } = io();
        const send = vi
            .fn()
            .mockRejectedValue(new Error('This user cannot reach the Chronos app.'));

        await expect(runCli(['status'], sink, send, () => ['/s'])).resolves.toBe(EXIT.APP);
        expect(err).toEqual(['This user cannot reach the Chronos app.']);
    });

    it('accepts only answers shaped like a CLI response', () => {
        expect(isCliResponse({ ok: true, result: { kind: 'tasks', tasks: [] } })).toBe(true);
        expect(isCliResponse({ ok: false, error: { code: 'signed_out' } })).toBe(true);

        for (const odd of [
            null,
            1,
            'x',
            {},
            { ok: true },
            { ok: false, error: null },
            { ok: 'yes' }
        ]) {
            expect(isCliResponse(odd)).toBe(false);
        }
    });

    it('says the answer could not be read instead of crashing on an odd result', async () => {
        const { err, sink } = io();
        const odd = { ok: true, result: { kind: 'entries' } } as unknown as CliResponse;

        await expect(
            runCli(['entries'], sink, vi.fn().mockResolvedValue(odd), () => ['/s'])
        ).resolves.toBe(EXIT.APP);
        expect(err).toEqual([
            'Chronos sent an answer the CLI could not read. Update Chronos and try again.'
        ]);
    });
});
