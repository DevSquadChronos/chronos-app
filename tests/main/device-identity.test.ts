import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_DATA_DIR = '/tmp/chronos-app-test-device-identity';
const DEVICE_ID_PATH = join(USER_DATA_DIR, 'device-id');
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

vi.mock('electron', () => ({
    app: {
        getPath: vi.fn().mockReturnValue(USER_DATA_DIR),
        getVersion: vi.fn().mockReturnValue('0.2.0')
    }
}));

async function loadIdentity() {
    vi.resetModules();

    return import('@/main/services/device/identity');
}

describe('device identity', () => {
    beforeEach(() => {
        rmSync(USER_DATA_DIR, { recursive: true, force: true });
        mkdirSync(USER_DATA_DIR, { recursive: true });
    });

    afterEach(() => {
        rmSync(USER_DATA_DIR, { recursive: true, force: true });
    });

    it('generates a uuid on first use and stores it', async () => {
        const { getDeviceId } = await loadIdentity();

        const deviceId = getDeviceId();

        expect(deviceId).toMatch(UUID_PATTERN);
        expect(readFileSync(DEVICE_ID_PATH, 'utf8')).toBe(deviceId);
    });

    it('keeps the same id across calls and app restarts', async () => {
        const first = (await loadIdentity()).getDeviceId();

        expect((await loadIdentity()).getDeviceId()).toBe(first);
    });

    it('replaces a stored value that is not a uuid', async () => {
        writeFileSync(DEVICE_ID_PATH, 'not-a-uuid');

        const deviceId = (await loadIdentity()).getDeviceId();

        expect(deviceId).toMatch(UUID_PATTERN);
        expect(readFileSync(DEVICE_ID_PATH, 'utf8')).toBe(deviceId);
    });

    it('describes the device with its id, computer name and app version', async () => {
        const { getDeviceId, getDeviceInfo } = await loadIdentity();

        expect(getDeviceInfo()).toEqual({
            identifier: getDeviceId(),
            computer_name: hostname(),
            app_version: '0.2.0'
        });
    });
});
