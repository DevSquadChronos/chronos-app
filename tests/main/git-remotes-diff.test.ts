import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StrippedUrl } from '@/main/types/git-remotes';

const persistEvents = vi.fn();

vi.mock('@/main/services/git-remotes/queue', () => ({
    persistEvents: (...args: unknown[]) => persistEvents(...args)
}));

const CONFIG = '/Users/ana/Projects/chronos/.git/config';
const CONTEXT = {
    userId: 'member-1',
    organizationSlug: 'atlas-labs',
    occurredAt: '2026-10-15T12:00:00+00:00'
};

function urls(entries: Record<string, string>): Map<string, StrippedUrl> {
    return new Map(Object.entries(entries)) as Map<string, StrippedUrl>;
}

function parsed(entries: Record<string, string>, worktree: string | null = null) {
    return { kind: 'parsed' as const, config: { remotes: urls(entries), worktree } };
}

async function load() {
    vi.resetModules();

    const diff = await import('@/main/services/git-remotes/diff');
    const known = await import('@/main/services/git-remotes/known-remotes');

    return { diff, known };
}

describe('git remotes diff', () => {
    beforeEach(() => {
        persistEvents
            .mockReset()
            .mockImplementation((_context, events: unknown[]) => events.length);
    });

    describe('repositoryPathFor', () => {
        it('uses the parent of .git for a regular repository', async () => {
            const { diff } = await load();

            expect(diff.repositoryPathFor(CONFIG, null)).toBe('/Users/ana/Projects/chronos');
        });

        it('resolves core.worktree for a submodule', async () => {
            const { diff } = await load();

            expect(
                diff.repositoryPathFor(
                    '/Users/ana/Projects/chronos/.git/modules/lib/ui/config',
                    '../../../../lib/ui'
                )
            ).toBe('/Users/ana/Projects/chronos/lib/ui');
        });

        it('falls back to the module name when a submodule has no worktree', async () => {
            const { diff } = await load();

            expect(
                diff.repositoryPathFor(
                    '/Users/ana/Projects/chronos/.git/modules/vendor/config',
                    null
                )
            ).toBe('/Users/ana/Projects/chronos/vendor');
        });
    });

    it('records an unknown path silently inside a silent root', async () => {
        const { diff, known } = await load();

        expect(diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true)).toBe(0);
        expect(persistEvents).not.toHaveBeenCalled();
        expect(known.getKnown(CONFIG)?.remotes.get('origin')).toBe('a');
    });

    it('reports every remote of an unknown path outside a silent root as added', async () => {
        const { diff } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a', upstream: 'b' }), false);

        expect(persistEvents).toHaveBeenCalledWith(CONTEXT, [
            expect.objectContaining({ action: 'added', remoteName: 'origin', url: 'a' }),
            expect.objectContaining({ action: 'added', remoteName: 'upstream', url: 'b' })
        ]);
    });

    it('reports added, changed and removed against the known remotes', async () => {
        const { diff } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a', fork: 'f' }), true);
        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'b', upstream: 'u' }), false);

        expect(persistEvents).toHaveBeenCalledTimes(1);
        expect(persistEvents.mock.calls[0][1]).toEqual([
            {
                action: 'changed',
                repositoryPath: '/Users/ana/Projects/chronos',
                remoteName: 'origin',
                url: 'b',
                previousUrl: 'a'
            },
            {
                action: 'added',
                repositoryPath: '/Users/ana/Projects/chronos',
                remoteName: 'upstream',
                url: 'u',
                previousUrl: null
            },
            {
                action: 'removed',
                repositoryPath: '/Users/ana/Projects/chronos',
                remoteName: 'fork',
                url: 'f',
                previousUrl: null
            }
        ]);
    });

    it('compares a known path normally even inside a silent root', async () => {
        const { diff } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true);
        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'b' }), true);

        expect(persistEvents.mock.calls[0][1]).toEqual([
            expect.objectContaining({ action: 'changed', url: 'b', previousUrl: 'a' })
        ]);
    });

    it('persists nothing when the remotes did not change', async () => {
        const { diff } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true);

        expect(diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), false)).toBe(0);
        expect(persistEvents).toHaveBeenCalledWith(CONTEXT, []);
    });

    it('forgets a missing config without an event', async () => {
        const { diff, known } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true);
        diff.applyConfigRead(CONTEXT, CONFIG, { kind: 'missing' }, false);

        expect(known.getKnown(CONFIG)).toBeUndefined();
        expect(persistEvents).not.toHaveBeenCalled();
    });

    it('keeps the known state when the config is unreadable', async () => {
        const { diff, known } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true);
        diff.applyConfigRead(CONTEXT, CONFIG, { kind: 'unreadable' }, false);

        expect(known.getKnown(CONFIG)?.remotes.get('origin')).toBe('a');
        expect(persistEvents).not.toHaveBeenCalled();
    });

    it('keeps the known state when persisting fails, so the change is reported on the next read', async () => {
        const { diff, known } = await load();

        diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'a' }), true);
        persistEvents.mockImplementationOnce(() => {
            throw new Error('disk full');
        });

        expect(() => diff.applyConfigRead(CONTEXT, CONFIG, parsed({ origin: 'b' }), false)).toThrow(
            'disk full'
        );
        expect(known.getKnown(CONFIG)?.remotes.get('origin')).toBe('a');
    });
});
