import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';

const DEVICE_ID_FILE_NAME = 'device-id';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DeviceInfo {
    identifier: string;
    computer_name: string;
    app_version: string;
}

let cachedDeviceId: string | null = null;

function deviceIdFilePath(): string {
    return join(app.getPath('userData'), DEVICE_ID_FILE_NAME);
}

function readStoredDeviceId(): string | null {
    const filePath = deviceIdFilePath();

    if (!existsSync(filePath)) {
        return null;
    }

    try {
        const stored = readFileSync(filePath, 'utf8').trim();

        return UUID_PATTERN.test(stored) ? stored : null;
    } catch {
        return null;
    }
}

/** A random id for this computer, created once and kept across restarts, sign-outs and updates. */
export function getDeviceId(): string {
    if (cachedDeviceId !== null) {
        return cachedDeviceId;
    }

    let deviceId = readStoredDeviceId();

    if (deviceId === null) {
        deviceId = randomUUID();

        try {
            writeFileSync(deviceIdFilePath(), deviceId);
        } catch (error) {
            console.error('[device] could not store the device id', error);
        }
    }

    cachedDeviceId = deviceId;

    return deviceId;
}

export function getDeviceInfo(): DeviceInfo {
    return {
        identifier: getDeviceId(),
        computer_name: hostname(),
        app_version: app.getVersion()
    };
}
