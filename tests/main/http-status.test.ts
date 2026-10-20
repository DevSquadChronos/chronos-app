import { describe, expect, it } from 'vitest';
import { classifyHttpFailure } from '@/main/constants/http-status';

describe('classifyHttpFailure', () => {
    it.each([400, 409])(
        'treats a %i signature rejection as a signature failure, kept and retried',
        (status) => {
            expect(classifyHttpFailure(status)).toBe('signature');
        }
    );

    it.each([401, 403])('treats %i as an account-level failure', (status) => {
        expect(classifyHttpFailure(status)).toBe('account');
    });

    it.each([404, 422])('treats %i as a rejected item', (status) => {
        expect(classifyHttpFailure(status)).toBe('rejected');
    });

    it('treats 429 as throttled, kept and retried with backoff', () => {
        expect(classifyHttpFailure(429)).toBe('throttled');
    });

    it.each([500, 502, 503])('treats %i as retryable', (status) => {
        expect(classifyHttpFailure(status)).toBe('retryable');
    });
});
