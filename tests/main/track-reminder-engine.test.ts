import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/dtt-app-test-track-reminder-engine';
const STATE_FILE = join(DIR, 'track-reminder-state.json');
const NOW = new Date(2026, 5, 10, 10, 0, 0).getTime();

const power = new EventEmitter();
const startIdleSidecar = vi.fn();
const stopIdleSidecar = vi.fn();
const consumeTrackReminderSignal = vi.fn();
const getTracking = vi.fn();
const getActiveOrganizationSlug = vi.fn();
const readSession = vi.fn();
let enabled = true;
const settingListeners = new Set<(value: boolean) => void>();

vi.mock('electron', () => ({
    app: { getPath: () => DIR },
    powerMonitor: power
}));
vi.mock('@/main/services/idle-sidecar', () => ({
    startIdleSidecar: (...args: unknown[]) => startIdleSidecar(...args),
    stopIdleSidecar: (...args: unknown[]) => stopIdleSidecar(...args),
    consumeTrackReminderSignal: () => consumeTrackReminderSignal()
}));
vi.mock('@/main/services/tracking', () => ({ getTracking: () => getTracking() }));
vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: () => getActiveOrganizationSlug()
}));
vi.mock('@/main/services/storage', () => ({ readSession: () => readSession() }));
vi.mock('@/main/services/track-reminder/settings', () => ({
    isTrackReminderEnabled: () => enabled,
    onTrackReminderEnabledChange: (listener: (value: boolean) => void) => {
        settingListeners.add(listener);
        return () => settingListeners.delete(listener);
    }
}));

const ACTIVE = { mouseIdleMs: 500, keyboardIdleMs: 500, source: 'sidecar' as const };
const IDLE = { mouseIdleMs: 90_000, keyboardIdleMs: 90_000, source: 'sidecar' as const };
const MIN = 60_000;

async function load() {
    vi.resetModules();

    return import('@/main/services/track-reminder');
}

async function setup() {
    const engine = await load();
    const onRemind = vi.fn();

    engine.configureTrackReminder({ onRemind });
    engine.startTrackReminder();

    return { engine, onRemind };
}

function activeFor(ms: number): Promise<void> {
    return vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    power.removeAllListeners();
    settingListeners.clear();
    enabled = true;
    startIdleSidecar.mockReset();
    stopIdleSidecar.mockReset();
    consumeTrackReminderSignal.mockReset();
    consumeTrackReminderSignal.mockReturnValue(ACTIVE);
    getTracking.mockReset();
    getTracking.mockReturnValue(null);
    getActiveOrganizationSlug.mockReset();
    getActiveOrganizationSlug.mockReturnValue('acme');
    readSession.mockReset();
    readSession.mockReturnValue({ token: 't', userId: 'u' });
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    rmSync(DIR, { recursive: true, force: true });
});

describe('track reminder engine', () => {
    it('fires once after 2 minutes of sustained input', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN);
        expect(onRemind).not.toHaveBeenCalled();

        await activeFor(MIN + 5_000);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('does not fire again within the cooldown, then fires after it', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(55 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(10 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('honours the snooze window', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(3 * MIN);
        engine.snoozeTrackReminder();
        await activeFor(29 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(2 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('honours the dismiss window', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(3 * MIN);
        engine.dismissTrackReminder();
        await activeFor(115 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(10 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('fires at most 3 times per local day', async () => {
        const { onRemind } = await setup();

        await activeFor(5 * 60 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(3);
    });

    it('never fires while a session is running or paused', async () => {
        const { onRemind } = await setup();

        getTracking.mockReturnValue({ status: 'running' });
        await activeFor(5 * MIN);
        getTracking.mockReturnValue({ status: 'paused' });
        await activeFor(5 * MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('needs a fresh streak after a session ends', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN + 30_000);
        getTracking.mockReturnValue({ status: 'running' });
        await activeFor(10_000);
        getTracking.mockReturnValue(null);
        await activeFor(MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('never fires when signed out or without an active organization', async () => {
        const { onRemind } = await setup();

        readSession.mockReturnValue(null);
        await activeFor(5 * MIN);
        readSession.mockReturnValue({ token: 't', userId: 'u' });
        getActiveOrganizationSlug.mockReturnValue(null);
        await activeFor(5 * MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('does not run with the setting off and follows it live', async () => {
        enabled = false;
        const { onRemind } = await setup();

        expect(startIdleSidecar).not.toHaveBeenCalled();
        await activeFor(5 * MIN);
        expect(onRemind).not.toHaveBeenCalled();

        enabled = true;
        for (const listener of settingListeners) listener(true);
        expect(startIdleSidecar).toHaveBeenCalledWith('track-reminder');

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        enabled = false;
        for (const listener of settingListeners) listener(false);
        expect(stopIdleSidecar).toHaveBeenCalledWith('track-reminder');
    });

    it('does not count idle time or a gap toward the streak', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN + 30_000);
        consumeTrackReminderSignal.mockReturnValue(IDLE);
        await activeFor(20_000);
        consumeTrackReminderSignal.mockReturnValue(ACTIVE);
        await activeFor(MIN + 30_000);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('resets on lock-screen and counts nothing while locked', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN + 30_000);
        power.emit('lock-screen');
        await activeFor(5 * MIN);
        expect(onRemind).not.toHaveBeenCalled();

        power.emit('unlock-screen');
        await activeFor(MIN);
        expect(onRemind).not.toHaveBeenCalled();

        await activeFor(MIN + 5_000);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('resets on suspend', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN + 30_000);
        power.emit('suspend');
        power.emit('unlock-screen');
        await activeFor(MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('watches again after suspend and resume without a screen lock', async () => {
        const { onRemind } = await setup();

        await activeFor(MIN + 30_000);
        power.emit('suspend');
        power.emit('resume');
        await activeFor(MIN);
        expect(onRemind).not.toHaveBeenCalled();

        await activeFor(MIN + 5_000);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('resetTrackReminderStreak drops the streak', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(MIN + 30_000);
        engine.resetTrackReminderStreak();
        await activeFor(MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('catches and logs a throwing handler', async () => {
        const engine = await load();

        engine.configureTrackReminder({
            onRemind: () => {
                throw new Error('boom');
            }
        });
        engine.startTrackReminder();

        await activeFor(3 * MIN);

        expect(console.error).toHaveBeenCalledWith(
            '[track-reminder] remind handler failed',
            expect.any(Error)
        );
    });

    it('keeps the cooldown across a module reload', async () => {
        const first = await setup();

        await activeFor(3 * MIN);
        expect(first.onRemind).toHaveBeenCalledTimes(1);
        first.engine.stopTrackReminder();

        const second = await setup();

        await activeFor(10 * MIN);
        expect(second.onRemind).not.toHaveBeenCalled();
    });

    it('stop releases the sidecar owner and stops polling', async () => {
        const { engine, onRemind } = await setup();

        engine.stopTrackReminder();

        expect(stopIdleSidecar).toHaveBeenCalledWith('track-reminder');
        expect(power.listenerCount('lock-screen')).toBe(0);

        await activeFor(5 * MIN);
        expect(onRemind).not.toHaveBeenCalled();
    });

    it('forget deletes the state file and clears the cooldown', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(existsSync(STATE_FILE)).toBe(true);

        engine.forgetTrackReminderState();
        expect(existsSync(STATE_FILE)).toBe(false);

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });
});
