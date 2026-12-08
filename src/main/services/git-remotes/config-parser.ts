import type { ParsedRemotes } from '@/main/types/git-remotes';
import { stripUrlCredentials } from './url';

export interface ParsedGitConfig {
    remotes: ParsedRemotes;
    worktree: string | null;
}

export class GitConfigParseError extends Error {
    constructor(line: number) {
        super(`invalid git config at line ${line}`);
        this.name = 'GitConfigParseError';
    }
}

const HEADER = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\](.*)$/;
const KEY = /^([A-Za-z][A-Za-z0-9-]*)\s*(?:=(.*))?$/;
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', b: '\b', '"': '"', '\\': '\\' };

interface Section {
    name: string;
    subsection: string | null;
}

function endsWithContinuation(line: string): boolean {
    const trailing = /\\+$/.exec(line)?.[0].length ?? 0;

    return trailing % 2 === 1;
}

function logicalLines(text: string): { text: string; line: number }[] {
    const physical = text.split(/\r?\n/);
    const lines: { text: string; line: number }[] = [];

    for (let index = 0; index < physical.length; index += 1) {
        const start = index;
        let current = physical[index];

        while (endsWithContinuation(current) && index + 1 < physical.length) {
            index += 1;
            current = current.slice(0, -1) + physical[index];
        }

        lines.push({ text: current, line: start + 1 });
    }

    return lines;
}

function parseValue(raw: string, line: number): string {
    let value = '';
    let pendingSpace = '';
    let quoted = false;

    for (let index = 0; index < raw.length; index += 1) {
        const char = raw[index];

        if (char === '\\') {
            const escaped = ESCAPES[raw[index + 1] ?? ''];

            if (escaped === undefined) {
                throw new GitConfigParseError(line);
            }

            value += pendingSpace + escaped;
            pendingSpace = '';
            index += 1;
            continue;
        }

        if (char === '"') {
            quoted = !quoted;
            continue;
        }

        if (!quoted && (char === ';' || char === '#')) {
            break;
        }

        if (!quoted && (char === ' ' || char === '\t')) {
            if (value) {
                pendingSpace += char;
            }

            continue;
        }

        value += pendingSpace + char;
        pendingSpace = '';
    }

    if (quoted) {
        throw new GitConfigParseError(line);
    }

    return value;
}

function parseHeader(match: RegExpExecArray): Section {
    const [, rawName, quotedSubsection] = match;

    if (quotedSubsection !== undefined) {
        return {
            name: rawName.toLowerCase(),
            subsection: quotedSubsection.replace(/\\(.)/g, '$1')
        };
    }

    const dot = rawName.indexOf('.');

    if (dot === -1) {
        return { name: rawName.toLowerCase(), subsection: null };
    }

    return {
        name: rawName.slice(0, dot).toLowerCase(),
        subsection: rawName.slice(dot + 1).toLowerCase()
    };
}

export function parseGitConfig(text: string): ParsedGitConfig {
    const remotes: ParsedRemotes = new Map();
    let worktree: string | null = null;
    let section: Section | null = null;

    const applyKey = (key: string, value: string | null): void => {
        if (!section || value === null) {
            return;
        }

        if (section.name === 'remote' && section.subsection && key === 'url') {
            if (value && !remotes.has(section.subsection)) {
                remotes.set(section.subsection, stripUrlCredentials(value));
            }

            return;
        }

        if (section.name === 'core' && section.subsection === null && key === 'worktree') {
            worktree = value || null;
        }
    };

    const parseKeyLine = (content: string, line: number): void => {
        const match = KEY.exec(content);

        if (!match) {
            throw new GitConfigParseError(line);
        }

        const [, key, rawValue] = match;

        applyKey(key.toLowerCase(), rawValue === undefined ? null : parseValue(rawValue, line));
    };

    for (const { text: rawLine, line } of logicalLines(text)) {
        const content = rawLine.trim();

        if (!content || content.startsWith('#') || content.startsWith(';')) {
            continue;
        }

        if (content.startsWith('[')) {
            const header = HEADER.exec(content);

            if (!header) {
                throw new GitConfigParseError(line);
            }

            section = parseHeader(header);

            const rest = header[3].trim();

            if (rest && !rest.startsWith('#') && !rest.startsWith(';')) {
                parseKeyLine(rest, line);
            }

            continue;
        }

        parseKeyLine(content, line);
    }

    return { remotes, worktree };
}
