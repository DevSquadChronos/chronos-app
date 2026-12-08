import { describe, expect, it } from 'vitest';
import { stripUrlCredentials } from '@/main/services/git-remotes/url';

describe('stripUrlCredentials', () => {
    it.each([
        ['https://user:ghp_token@github.com/org/repo.git', 'https://github.com/org/repo.git'],
        ['https://ghp_token@github.com/org/repo.git', 'https://github.com/org/repo.git'],
        ['http://u:p@internal.host:8080/repo', 'http://internal.host:8080/repo'],
        ['HTTPS://User:Secret@GitHub.com/Org/Repo', 'HTTPS://GitHub.com/Org/Repo'],
        ['ssh://git:secret@host:22/org/repo.git', 'ssh://git@host:22/org/repo.git'],
        ['git+ssh://git:secret@host/org/repo.git', 'git+ssh://git@host/org/repo.git'],
        ['git://user:pass@host/repo.git', 'git://host/repo.git']
    ])('strips credentials from %s', (input, expected) => {
        expect(stripUrlCredentials(input)).toBe(expected);
    });

    it.each([
        'ssh://git@host/org/repo.git',
        'git@github.com:org/repo.git',
        '/Users/ana/mirrors/repo.git',
        'file:///x',
        'https://github.com/org/repo.git?ref=main#readme',
        '../relative/repo'
    ])('keeps %s unchanged', (input) => {
        expect(stripUrlCredentials(input)).toBe(input);
    });

    it('keeps the query and path after stripping', () => {
        expect(stripUrlCredentials('https://t@host/org/repo.git?token=keep')).toBe(
            'https://host/org/repo.git?token=keep'
        );
    });
});
