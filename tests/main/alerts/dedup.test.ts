import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-alerts-dedup';
const SHOWN_FILE = join(DIR, 'shown-alert-notifications.json');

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

    it('treats a corrupt shown-ids file as empty', async () => {
        writeFileSync(SHOWN_FILE, '{not json');
        const { hasSeenNotification, recordNotificationShown } = await loadDedup();

        expect(hasSeenNotification('a')).toBe(false);
        recordNotificationShown('a');
        expect(hasSeenNotification('a')).toBe(true);
    });

    it('treats a shown-ids file that is not an array as empty', async () => {
        writeFileSync(SHOWN_FILE, JSON.stringify({ ids: ['a'] }));
        const { hasSeenNotification } = await loadDedup();

        expect(hasSeenNotification('a')).toBe(false);
    });

    it('keeps only string ids from the file', async () => {
        writeFileSync(SHOWN_FILE, JSON.stringify([7, null, 'kept']));
        const { hasSeenNotification, recordNotificationShown } = await loadDedup();

        expect(hasSeenNotification('kept')).toBe(true);
        recordNotificationShown('fresh');
        expect(JSON.parse(readFileSync(SHOWN_FILE, 'utf8'))).toEqual(['fresh', 'kept']);
    });

    it('does not throw and reports nothing seen when the file cannot be written', async () => {
        mkdirSync(SHOWN_FILE);
        const { hasSeenNotification, recordNotificationShown } = await loadDedup();

        expect(() => recordNotificationShown('a')).not.toThrow();
        expect(hasSeenNotification('a')).toBe(false);
    });
});
