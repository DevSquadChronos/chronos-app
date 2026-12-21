import { describe, expect, it } from 'vitest';
import { GitConfigParseError, parseGitConfig } from '@/main/services/git-remotes/config-parser';

function remotes(text: string): Record<string, string> {
    return Object.fromEntries(parseGitConfig(text).remotes);
}

describe('parseGitConfig', () => {
    it('reads the url of each remote section', () => {
        expect(
            remotes(`[core]
\trepositoryformatversion = 0
[remote "origin"]
\turl = git@github.com:org/repo.git
\tfetch = +refs/heads/*:refs/remotes/origin/*
[remote "upstream"]
\turl = https://github.com/upstream/repo.git
[branch "main"]
\tremote = origin
`)
        ).toEqual({
            origin: 'git@github.com:org/repo.git',
            upstream: 'https://github.com/upstream/repo.git'
        });
    });

    it('keeps the first url and ignores later urls and pushurl', () => {
        expect(
            remotes(`[remote "origin"]
\turl = https://first.example/repo.git
\turl = https://second.example/repo.git
\tpushurl = https://push.example/repo.git
`)
        ).toEqual({ origin: 'https://first.example/repo.git' });
    });

    it('ignores a remote without url, an empty url and a bare url key', () => {
        expect(
            remotes(`[remote "a"]
\tfetch = +refs/heads/*:refs/remotes/a/*
[remote "b"]
\turl =
[remote "c"]
\turl
`)
        ).toEqual({});
    });

    it('treats section and key names case-insensitively and subsections case-sensitively', () => {
        expect(
            remotes(`[REMOTE "Origin"]
\tURL = https://example.com/a.git
[Remote "origin"]
\tUrl = https://example.com/b.git
`)
        ).toEqual({ Origin: 'https://example.com/a.git', origin: 'https://example.com/b.git' });
    });

    it('lowercases the legacy dotted subsection form', () => {
        expect(remotes('[remote.Origin]\n\turl = https://example.com/a.git\n')).toEqual({
            origin: 'https://example.com/a.git'
        });
    });

    it('unescapes quoted subsection names', () => {
        expect(remotes('[remote "my \\"fork\\""]\n\turl = https://example.com/a.git\n')).toEqual({
            'my "fork"': 'https://example.com/a.git'
        });
    });

    it('drops comments outside quotes and keeps them inside quotes', () => {
        expect(
            remotes(`# leading comment
; another
[remote "origin"] # trailing
\turl = https://example.com/a.git ; note
[remote "quoted"]
\turl = "https://example.com/a#b.git"
`)
        ).toEqual({
            origin: 'https://example.com/a.git',
            quoted: 'https://example.com/a#b.git'
        });
    });

    it('joins continuation lines and handles escapes', () => {
        expect(remotes('[remote "origin"]\n\turl = https://example.com/\\\nrepo.git\n')).toEqual({
            origin: 'https://example.com/repo.git'
        });
    });

    it('keeps an even run of trailing backslashes on its own line', () => {
        expect(
            remotes(
                '[remote "origin"]\n\turl = https://example.com/a\\\\\n[remote "b"]\n\turl = x\n'
            )
        ).toEqual({ origin: 'https://example.com/a\\', b: 'x' });
    });

    it('parses a line with a long run of backslashes without stalling', () => {
        const startedAt = performance.now();

        expect(
            remotes(
                `[remote "origin"]\n\turl = https://example.com/a.git\n# ${'\\'.repeat(100_000)}x\n`
            )
        ).toEqual({ origin: 'https://example.com/a.git' });
        expect(performance.now() - startedAt).toBeLessThan(2000);
    });

    it('accepts a key on the header line', () => {
        expect(remotes('[remote "origin"] url = https://example.com/a.git\n')).toEqual({
            origin: 'https://example.com/a.git'
        });
    });

    it('does not follow include sections', () => {
        expect(
            remotes(`[include]
\tpath = ~/secret/config
[includeIf "gitdir:~/work/"]
\tpath = ~/work/config
`)
        ).toEqual({});
    });

    it('strips credentials from urls', () => {
        expect(remotes('[remote "origin"]\n\turl = https://user:tok@github.com/o/r.git\n')).toEqual(
            { origin: 'https://github.com/o/r.git' }
        );
    });

    it('exposes core.worktree', () => {
        expect(parseGitConfig('[core]\n\tworktree = ../../../lib/ui\n').worktree).toBe(
            '../../../lib/ui'
        );
        expect(parseGitConfig('[core]\n\tbare = false\n').worktree).toBeNull();
    });

    it.each([
        ['an unterminated quote', '[remote "origin"]\n\turl = "https://example.com\n'],
        ['an unknown escape', '[remote "origin"]\n\turl = https://example.com/\\q\n'],
        ['a broken header', '[remote "origin"\n\turl = x\n'],
        ['a line that is neither header nor key', '[core]\n\t= value\n']
    ])('throws GitConfigParseError on %s', (_label, text) => {
        expect(() => parseGitConfig(text)).toThrow(GitConfigParseError);
    });

    it('handles CRLF line endings', () => {
        expect(remotes('[remote "origin"]\r\n\turl = https://example.com/a.git\r\n')).toEqual({
            origin: 'https://example.com/a.git'
        });
    });
});
