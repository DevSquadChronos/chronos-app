import { describe, expect, it } from 'vitest';
import { parseAlertNotification } from '@/main/services/live-updates/alert-notification';

const base = {
    id: 'alert-1',
    title: 'Hourly check-in',
    body: 'You have added 2h to Design system audit.',
    organizationSlug: 'devsquad-rmfl'
};

describe('parseAlertNotification', () => {
    it('accepts a hours_on_task payload with taskId', () => {
        const parsed = parseAlertNotification({ ...base, kind: 'hours_on_task', taskId: 12 });

        expect(parsed).not.toBeNull();
        expect(parsed?.kind).toBe('hours_on_task');
        expect(parsed?.taskId).toBe(12);
    });

    it('accepts a task_estimate payload with taskId', () => {
        const parsed = parseAlertNotification({ ...base, kind: 'task_estimate', taskId: 7 });

        expect(parsed?.kind).toBe('task_estimate');
    });

    it('accepts an idle_time payload without taskId', () => {
        const parsed = parseAlertNotification({ ...base, kind: 'idle_time' });

        expect(parsed?.kind).toBe('idle_time');
        expect(parsed?.taskId).toBeUndefined();
    });

    it('accepts a suspicious_command payload without taskId', () => {
        const parsed = parseAlertNotification({
            ...base,
            id: 'suspicious-activity-event:42',
            kind: 'suspicious_command'
        });

        expect(parsed?.kind).toBe('suspicious_command');
        expect(parsed?.taskId).toBeUndefined();
    });

    it('rejects a suspicious_command payload carrying a taskId', () => {
        expect(
            parseAlertNotification({ ...base, kind: 'suspicious_command', taskId: 3 })
        ).toBeNull();
    });

    it('rejects an unknown kind', () => {
        expect(parseAlertNotification({ ...base, kind: 'other', taskId: 1 })).toBeNull();
    });

    it.each(['hours_on_task', 'task_estimate'])('rejects a %s payload without taskId', (kind) => {
        expect(parseAlertNotification({ ...base, kind })).toBeNull();
    });

    it('rejects an idle_time payload carrying a taskId', () => {
        expect(parseAlertNotification({ ...base, kind: 'idle_time', taskId: 3 })).toBeNull();
    });

    it('rejects a malformed organizationSlug', () => {
        expect(
            parseAlertNotification({ ...base, kind: 'idle_time', organizationSlug: 'Bad Slug' })
        ).toBeNull();
    });

    it('rejects extra fields', () => {
        expect(parseAlertNotification({ ...base, kind: 'idle_time', extra: true })).toBeNull();
    });

    it('rejects an over-length title', () => {
        expect(
            parseAlertNotification({ ...base, kind: 'idle_time', title: 'x'.repeat(257) })
        ).toBeNull();
    });

    it('rejects a non-object', () => {
        expect(parseAlertNotification(null)).toBeNull();
        expect(parseAlertNotification('nope')).toBeNull();
    });
});
