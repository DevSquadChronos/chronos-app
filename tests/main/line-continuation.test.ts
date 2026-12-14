import { describe, expect, it } from 'vitest';
import { endsWithLineContinuation } from '@/main/services/line-continuation';

describe('endsWithLineContinuation', () => {
    it.each([
        ['', false],
        ['ls', false],
        ['ls \\', true],
        ['ls \\\\', false],
        ['ls \\\\\\', true],
        ['\\', true],
        ['a\\b', false]
    ])('reads %j as %s', (line, expected) => {
        expect(endsWithLineContinuation(line)).toBe(expected);
    });

    it('stays linear on a long run of backslashes that does not end the line', () => {
        const line = `${'\\'.repeat(200_000)}x`;
        const startedAt = performance.now();

        expect(endsWithLineContinuation(line)).toBe(false);
        expect(performance.now() - startedAt).toBeLessThan(2000);
    });

    it('counts a long trailing run of backslashes', () => {
        expect(endsWithLineContinuation(`x${'\\'.repeat(200_001)}`)).toBe(true);
        expect(endsWithLineContinuation(`x${'\\'.repeat(200_000)}`)).toBe(false);
    });
});
