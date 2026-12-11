import { spawn } from 'node:child_process';
import type { ChildProcessByStdio } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { sidecarBinaryPath } from '@/main/services/idle-sidecar';
import type { UsbMonitorEvent } from '@/main/types/usb';

type UsbSidecar = ChildProcessByStdio<Writable, Readable, Readable>;
type Listener = (event: UsbMonitorEvent) => void;

const MAX_RESPAWN_ATTEMPTS = 3;
const RESPAWN_BACKOFF_MS = [1_000, 2_000, 4_000];

const nullableText = z.string().max(4096).nullable();
const nullableUint16 = z.number().int().min(0).max(65535).nullable();

const sidecarUsbLineSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('ready') }),
    z.object({
        type: z.literal('mounted'),
        initial: z.boolean(),
        deviceIdentifier: z.string().min(1).max(255),
        volumePath: z.string().startsWith('/').max(4096),
        volumeName: nullableText,
        volumeUuid: nullableText,
        vendor: nullableText,
        model: nullableText,
        vendorId: nullableUint16,
        productId: nullableUint16,
        capacityBytes: z.number().int().min(0).nullable(),
        filesystem: nullableText
    }),
    z.object({ type: z.literal('unmounted'), deviceIdentifier: z.string().min(1).max(255) })
]);

let child: UsbSidecar | null = null;
let listener: Listener | null = null;
let stopped = true;
let respawnAttempts = 0;
let respawnTimer: ReturnType<typeof setTimeout> | null = null;

function toEvent(line: string): UsbMonitorEvent | null {
    let raw: unknown;

    try {
        raw = JSON.parse(line);
    } catch {
        return null;
    }

    const parsed = sidecarUsbLineSchema.safeParse(raw);

    if (!parsed.success) {
        return null;
    }

    const data = parsed.data;

    if (data.type === 'ready') {
        return { kind: 'ready' };
    }

    if (data.type === 'unmounted') {
        return { kind: 'unmounted', deviceIdentifier: data.deviceIdentifier };
    }

    const { type: _type, initial, ...volume } = data;

    return { kind: 'mounted', initial, volume };
}

function handleLine(line: string): void {
    const event = toEvent(line);

    if (!event) {
        console.error('[usb-monitor] invalid line from sidecar, dropped');

        return;
    }

    respawnAttempts = 0;
    listener?.(event);
}

function clearRespawnTimer(): void {
    if (respawnTimer === null) {
        return;
    }

    clearTimeout(respawnTimer);
    respawnTimer = null;
}

function scheduleRespawn(): void {
    if (stopped) {
        return;
    }

    if (respawnAttempts >= MAX_RESPAWN_ATTEMPTS) {
        stopped = true;
        console.error(
            `[usb-monitor] gave up respawning after ${MAX_RESPAWN_ATTEMPTS} attempts — next heartbeat reconcile retries`
        );

        return;
    }

    const delay = RESPAWN_BACKOFF_MS[Math.min(respawnAttempts, RESPAWN_BACKOFF_MS.length - 1)];

    respawnAttempts += 1;
    respawnTimer = setTimeout(() => {
        respawnTimer = null;
        spawnSidecar();
    }, delay);
}

function handleUnexpectedEnd(spawned: UsbSidecar, reason: unknown): void {
    if (child !== spawned) {
        return;
    }

    child = null;
    console.error('[usb-monitor] sidecar stopped unexpectedly', reason);
    scheduleRespawn();
}

function spawnSidecar(): void {
    let spawned: UsbSidecar;

    try {
        spawned = spawn(sidecarBinaryPath(), ['usb'], { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (error) {
        console.error('[usb-monitor] failed to spawn sidecar', error);
        scheduleRespawn();

        return;
    }

    child = spawned;

    createInterface({ input: spawned.stdout }).on('line', handleLine);
    spawned.stdin.on('error', () => undefined);
    spawned.on('error', (error) => handleUnexpectedEnd(spawned, error));
    spawned.on('exit', (code) => handleUnexpectedEnd(spawned, `exit code ${code}`));
}

export function isUsbMonitorRunning(): boolean {
    return !stopped;
}

export function startUsbMonitor(onEvent: Listener): void {
    listener = onEvent;

    if (!stopped) {
        return;
    }

    stopped = false;
    respawnAttempts = 0;
    spawnSidecar();
}

export function stopUsbMonitor(): void {
    stopped = true;
    listener = null;
    clearRespawnTimer();

    if (!child) {
        return;
    }

    const current = child;

    child = null;
    current.stdin.end();
    current.kill();
}
