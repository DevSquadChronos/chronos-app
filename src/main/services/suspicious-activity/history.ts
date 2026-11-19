import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { HISTORY_MAX_BYTES, HISTORY_MAX_LINE_LENGTH } from '@/main/constants/suspicious-activity';
import { toBackendTimestamp } from '@/main/services/api';
import type { HistoryCommand, HistoryShell } from '@/main/types/suspicious-activity';

export interface HistoryWatcher {
    start(): Promise<void>;
    poll(): Promise<void>;
    stop(): void;
}

interface HistoryEntry {
    key: string;
    command: string;
    epochSeconds: number | null;
}

type Snapshot =
    | { kind: 'missing'; signature: string }
    | { kind: 'skipped'; signature: string }
    | { kind: 'read'; signature: string; entries: HistoryEntry[] };

const ZSH_EXTENDED = /^: (\d{1,12}):\d{1,12};([\s\S]*)$/;
const BASH_TIMESTAMP = /^#(\d{9,12})$/;

function endsWithContinuation(line: string): boolean {
    const trailing = line.length - line.replace(/\\+$/, '').length;

    return trailing % 2 === 1;
}

function parseZsh(lines: string[]): HistoryEntry[] {
    const entries: HistoryEntry[] = [];

    for (let index = 0; index < lines.length; index += 1) {
        let raw = lines[index];

        while (endsWithContinuation(raw) && index + 1 < lines.length) {
            index += 1;
            raw = `${raw}\n${lines[index]}`;
        }

        const extended = ZSH_EXTENDED.exec(raw);

        entries.push({
            key: raw,
            command: extended ? extended[2] : raw,
            epochSeconds: extended ? Number(extended[1]) : null
        });
    }

    return entries;
}

function parseBash(lines: string[]): HistoryEntry[] {
    const entries: HistoryEntry[] = [];
    let marker: string | null = null;

    for (const line of lines) {
        const timestamp = BASH_TIMESTAMP.exec(line);

        if (timestamp) {
            marker = line;
            continue;
        }

        entries.push({
            key: marker ? `${marker}\n${line}` : line,
            command: line,
            epochSeconds: marker ? Number(marker.slice(1)) : null
        });
        marker = null;
    }

    return entries;
}

function parseHistory(content: string, shell: HistoryShell): HistoryEntry[] {
    const lines = content.split('\n');

    if (lines.at(-1) === '') {
        lines.pop();
    }

    const entries = shell === 'zsh' ? parseZsh(lines) : parseBash(lines);

    return entries.filter((entry) => entry.command.trim() !== '');
}

function hashOf(key: string): string {
    return createHash('sha256').update(key).digest('hex');
}

function countEntries(entries: HistoryEntry[]): Map<string, number> {
    const counts = new Map<string, number>();

    for (const entry of entries) {
        const hash = hashOf(entry.key);
        counts.set(hash, (counts.get(hash) ?? 0) + 1);
    }

    return counts;
}

function timestampOf(entry: HistoryEntry): string {
    const date = entry.epochSeconds === null ? new Date() : new Date(entry.epochSeconds * 1000);

    return toBackendTimestamp((Number.isNaN(date.getTime()) ? new Date() : date).toISOString());
}

function errorCode(error: unknown): string {
    return (error as NodeJS.ErrnoException | null)?.code ?? 'UNKNOWN';
}

export function createHistoryWatcher(
    path: string,
    shell: HistoryShell,
    onCommand: (command: HistoryCommand) => void
): HistoryWatcher {
    let running = false;
    let busy = false;
    let generation = 0;
    let signature: string | null = null;
    let counts: Map<string, number> | null = null;

    async function snapshot(knownSignature: string | null): Promise<Snapshot | null> {
        let info;

        try {
            info = await stat(path);
        } catch (error) {
            if (errorCode(error) === 'ENOENT') {
                return { kind: 'missing', signature: 'missing' };
            }

            throw error;
        }

        const current = `${info.ino}:${info.size}:${info.mtimeMs}`;

        if (current === knownSignature) {
            return null;
        }

        if (!info.isFile()) {
            return { kind: 'skipped', signature: current };
        }

        if (info.size > HISTORY_MAX_BYTES) {
            console.warn('[suspicious-activity] history file too large, skipping', shell);

            return { kind: 'skipped', signature: current };
        }

        const content = await readFile(path, 'utf8');

        return { kind: 'read', signature: current, entries: parseHistory(content, shell) };
    }

    function report(entries: HistoryEntry[], previous: Map<string, number>): void {
        const seen = new Map<string, number>();

        for (const entry of entries) {
            const hash = hashOf(entry.key);
            const occurrence = (seen.get(hash) ?? 0) + 1;

            seen.set(hash, occurrence);

            if (occurrence <= (previous.get(hash) ?? 0)) {
                continue;
            }

            if (entry.command.length > HISTORY_MAX_LINE_LENGTH) {
                continue;
            }

            onCommand({ shell, command: entry.command, occurredAt: timestampOf(entry) });
        }
    }

    function apply(result: Snapshot): void {
        signature = result.signature;

        if (result.kind === 'missing') {
            counts = new Map();

            return;
        }

        if (result.kind === 'skipped') {
            return;
        }

        if (counts) {
            report(result.entries, counts);
        }

        counts = countEntries(result.entries);
    }

    async function run(task: () => Promise<void>): Promise<void> {
        if (busy) {
            return;
        }

        busy = true;

        try {
            await task();
        } catch (error) {
            console.error('[suspicious-activity] could not read history', shell, errorCode(error));
        } finally {
            busy = false;
        }
    }

    return {
        start() {
            generation += 1;
            running = true;
            signature = null;
            counts = null;

            const scheduledIn = generation;

            return run(async () => {
                const result = await snapshot(null);

                if (scheduledIn !== generation || !result) {
                    return;
                }

                signature = result.signature;
                counts = result.kind === 'read' ? countEntries(result.entries) : null;

                if (result.kind === 'missing') {
                    counts = new Map();
                }
            });
        },
        poll() {
            if (!running) {
                return Promise.resolve();
            }

            const scheduledIn = generation;

            return run(async () => {
                const result = await snapshot(signature);

                if (scheduledIn !== generation || !result) {
                    return;
                }

                apply(result);
            });
        },
        stop() {
            generation += 1;
            running = false;
            busy = false;
            signature = null;
            counts = null;
        }
    };
}
