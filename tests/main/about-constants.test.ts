import { afterEach, describe, expect, it, vi } from 'vitest';
import { licenseUrl, repositoryUrl } from '@/main/constants/about';

describe('about link constants (DTT-374)', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('reads the repository from the build define and derives the license url', () => {
        vi.stubEnv('CHRONOS_REPOSITORY_URL', 'https://github.com/DevSquadChronos/chronos-app');

        expect(repositoryUrl()).toBe('https://github.com/DevSquadChronos/chronos-app');
        expect(licenseUrl()).toBe(
            'https://github.com/DevSquadChronos/chronos-app/blob/HEAD/LICENSE'
        );
    });

    it.each([
        ['missing', ''],
        ['not https', 'http://github.com/DevSquadChronos/chronos-app'],
        ['another host', 'https://example.com/DevSquadChronos/chronos-app'],
        ['not a url', 'chronos-app'],
        ['a javascript url', 'javascript:alert(1)']
    ])('returns null when the define is %s', (_label, value) => {
        vi.stubEnv('CHRONOS_REPOSITORY_URL', value);

        expect(repositoryUrl()).toBeNull();
        expect(licenseUrl()).toBeNull();
    });
});
