import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/dtt-app-test-alerts-dedup';

vi.mock('electron', () => ({ app: { getPath: () => DIR } }));

async function loadDedup() {
    return import('@/main/native/notifications/dedup');
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
});

afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe('alert notification dedup', () => {
    it('reports an unseen id, then seen after recording', async () => {
        const { hasSeenNotification, recordNotificationShown } = await loadDedup();

        expect(hasSeenNotification('a')).toBe(false);
        recordNotificationShown('a');
        expect(hasSeenNotification('a')).toBe(true);
    });

    it('persists across reloads', async () => {
        const first = await loadDedup();
        first.recordNotificationShown('keep');

        vi.resetModules();
        const second = await loadDedup();
        expect(second.hasSeenNotification('keep')).toBe(true);
    });

    it('caps at 200 ids, evicting the oldest', async () => {
        const { hasSeenNotification, recordNotificationShown } = await loadDedup();

        for (let i = 0; i < 205; i++) {
            recordNotificationShown(`id-${i}`);
        }

        expect(hasSeenNotification('id-4')).toBe(false);
        expect(hasSeenNotification('id-5')).toBe(true);
        expect(hasSeenNotification('id-204')).toBe(true);
    });
});
