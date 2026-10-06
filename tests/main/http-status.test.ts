import { describe, expect, it } from 'vitest';
import { classifyHttpFailure } from '@/main/constants/http-status';

describe('classifyHttpFailure', () => {
    it('treats a 400 signature rejection as rejected so the data is discarded, never retried', () => {
        expect(classifyHttpFailure(400)).toBe('rejected');
    });

    it('keeps a 409 outdated-key response retryable', () => {
        expect(classifyHttpFailure(409)).toBe('retryable');
    });

    it.each([401, 403])('treats %i as an account-level failure', (status) => {
        expect(classifyHttpFailure(status)).toBe('account');
    });

    it.each([404, 422])('treats %i as a rejected item', (status) => {
        expect(classifyHttpFailure(status)).toBe('rejected');
    });
});
