import { dirname, resolve } from 'node:path';
import { GIT_REMOTE_ACTION } from '@/main/types/git-remotes';
import type { GitCaptureContext, NewGitRemoteEvent, ParsedRemotes } from '@/main/types/git-remotes';
import type { ParsedGitConfig } from './config-parser';
import { forgetKnown, getKnown, setKnown } from './known-remotes';
import { persistEvents } from './queue';

export type ConfigRead =
    { kind: 'parsed'; config: ParsedGitConfig } | { kind: 'missing' } | { kind: 'unreadable' };

const MODULES_SEGMENT = '/.git/modules/';
const CONFIG_SUFFIX = '/.git/config';

export function repositoryPathFor(configPath: string, worktree: string | null): string {
    const modulesIndex = configPath.indexOf(MODULES_SEGMENT);

    if (modulesIndex === -1) {
        return configPath.slice(0, -CONFIG_SUFFIX.length);
    }

    if (worktree) {
        return resolve(dirname(configPath), worktree);
    }

    const superproject = configPath.slice(0, modulesIndex);
    const moduleName = dirname(configPath).slice(modulesIndex + MODULES_SEGMENT.length);

    return `${superproject}/${moduleName}`;
}

export function diffRemotes(
    repositoryPath: string,
    previous: ParsedRemotes,
    next: ParsedRemotes
): NewGitRemoteEvent[] {
    const events: NewGitRemoteEvent[] = [];

    for (const [remoteName, url] of next) {
        const previousUrl = previous.get(remoteName);

        if (previousUrl === undefined) {
            events.push({
                action: GIT_REMOTE_ACTION.ADDED,
                repositoryPath,
                remoteName,
                url,
                previousUrl: null
            });
        } else if (previousUrl !== url) {
            events.push({
                action: GIT_REMOTE_ACTION.CHANGED,
                repositoryPath,
                remoteName,
                url,
                previousUrl
            });
        }
    }

    for (const [remoteName, url] of previous) {
        if (!next.has(remoteName)) {
            events.push({
                action: GIT_REMOTE_ACTION.REMOVED,
                repositoryPath,
                remoteName,
                url,
                previousUrl: null
            });
        }
    }

    return events;
}

export function applyConfigRead(
    context: GitCaptureContext,
    configPath: string,
    read: ConfigRead,
    silent: boolean
): number {
    if (read.kind === 'missing') {
        forgetKnown(configPath);

        return 0;
    }

    if (read.kind === 'unreadable') {
        return 0;
    }

    const known = getKnown(configPath);
    const repositoryPath =
        known?.repositoryPath ?? repositoryPathFor(configPath, read.config.worktree);
    const next = { repositoryPath, remotes: read.config.remotes };

    if (!known && silent) {
        setKnown(configPath, next);

        return 0;
    }

    const events = diffRemotes(repositoryPath, known?.remotes ?? new Map(), read.config.remotes);
    const inserted = persistEvents(context, events);

    setKnown(configPath, next);

    return inserted;
}
