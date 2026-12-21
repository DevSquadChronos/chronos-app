import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DIR = '/tmp/chronos-app-test-track-reminder-engine';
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
let minutes = 2;
const settingListeners = new Set<() => void>();

function changeSettings(): void {
    for (const listener of settingListeners) {
        listener();
    }
}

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
    getTrackReminderSettings: () => ({ enabled, firstReminderMinutes: minutes }),
    onTrackReminderSettingsChange: (listener: () => void) => {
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
    minutes = 2;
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

    it('never fires while a session is running', async () => {
        const { onRemind } = await setup();

        getTracking.mockReturnValue({ status: 'running' });
        await activeFor(5 * MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });

    it('fires while a session is paused', async () => {
        const { onRemind } = await setup();

        getTracking.mockReturnValue({ status: 'paused' });
        await activeFor(3 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(1);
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
        changeSettings();
        expect(startIdleSidecar).toHaveBeenCalledWith('track-reminder');

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        enabled = false;
        changeSettings();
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

    it('stop releases the sidecar owner and stops polling', async () => {
        const { engine, onRemind } = await setup();

        engine.stopTrackReminder();

        expect(stopIdleSidecar).toHaveBeenCalledWith('track-reminder');
        expect(power.listenerCount('lock-screen')).toBe(0);

        await activeFor(5 * MIN);
        expect(onRemind).not.toHaveBeenCalled();
    });

    it('forget deletes the state file and re-arms', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(existsSync(STATE_FILE)).toBe(true);

        engine.forgetTrackReminderState();
        expect(existsSync(STATE_FILE)).toBe(false);

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('never fires again however long the user keeps working', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(3 * 60 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('re-arms when a session ends and needs the full threshold again', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        getTracking.mockReturnValue({ status: 'running' });
        await activeFor(10 * MIN);
        getTracking.mockReturnValue(null);
        await activeFor(MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN + 10_000);
        expect(onRemind).toHaveBeenCalledTimes(2);

        await activeFor(60 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('re-arms when the timer is paused and needs the full threshold again', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        getTracking.mockReturnValue({ status: 'running' });
        await activeFor(MIN);
        getTracking.mockReturnValue({ status: 'paused' });
        await activeFor(MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN + 10_000);
        expect(onRemind).toHaveBeenCalledTimes(2);

        await activeFor(60 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('re-arms after the member was away from the computer for 5 minutes', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        consumeTrackReminderSignal.mockReturnValue({
            mouseIdleMs: 6 * MIN,
            keyboardIdleMs: 6 * MIN,
            source: 'sidecar'
        });
        await activeFor(MIN);
        consumeTrackReminderSignal.mockReturnValue(ACTIVE);
        await activeFor(MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN + 10_000);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('does not re-arm after a short break under 5 minutes', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        consumeTrackReminderSignal.mockReturnValue({
            mouseIdleMs: 3 * MIN,
            keyboardIdleMs: 3 * MIN,
            source: 'sidecar'
        });
        await activeFor(MIN);
        consumeTrackReminderSignal.mockReturnValue(ACTIVE);
        await activeFor(30 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('re-arms after a screen lock', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        power.emit('lock-screen');
        await activeFor(MIN);
        power.emit('unlock-screen');
        await activeFor(3 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('re-arms after suspend and resume', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        power.emit('suspend');
        power.emit('resume');
        await activeFor(3 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('does not double-fire when the member was away while a session ran', async () => {
        const { onRemind } = await setup();

        getTracking.mockReturnValue({ status: 'running' });
        consumeTrackReminderSignal.mockReturnValue({
            mouseIdleMs: 6 * MIN,
            keyboardIdleMs: 6 * MIN,
            source: 'sidecar'
        });
        await activeFor(MIN);
        consumeTrackReminderSignal.mockReturnValue(ACTIVE);
        getTracking.mockReturnValue(null);
        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(30 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('re-arms on a new local day', async () => {
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        vi.setSystemTime(new Date(2026, 5, 11, 0, 5, 0));
        await activeFor(3 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('needs a fresh threshold after midnight when work runs through it', async () => {
        vi.setSystemTime(new Date(2026, 5, 10, 23, 57, 0));
        const { onRemind } = await setup();

        await activeFor(2 * MIN + 5_000);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN + 30_000);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN + 20_000);
        expect(onRemind).toHaveBeenCalledTimes(1);

        await activeFor(MIN);
        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('does not recreate the state file when a session ends after forget', async () => {
        const { engine } = await setup();

        await activeFor(3 * MIN);
        getTracking.mockReturnValue({ status: 'running' });
        engine.noteTrackReminderTracking(true);
        await activeFor(MIN);
        engine.forgetTrackReminderState();
        getTracking.mockReturnValue(null);
        engine.noteTrackReminderTracking(false);

        expect(existsSync(STATE_FILE)).toBe(false);
    });

    it('keeps the disarmed state across a module reload', async () => {
        const first = await setup();

        await activeFor(3 * MIN);
        expect(first.onRemind).toHaveBeenCalledTimes(1);
        first.engine.stopTrackReminder();

        const second = await setup();

        await activeFor(10 * MIN);
        expect(second.onRemind).not.toHaveBeenCalled();
    });

    it('applies a changed minutes value live', async () => {
        minutes = 10;
        const { onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).not.toHaveBeenCalled();

        await activeFor(8 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('fires on the next poll when the minutes drop below the running streak', async () => {
        minutes = 30;
        const { onRemind } = await setup();

        await activeFor(5 * MIN);
        expect(onRemind).not.toHaveBeenCalled();

        minutes = 3;
        changeSettings();
        await activeFor(5_000);

        expect(onRemind).toHaveBeenCalledTimes(1);
    });

    it('noteTrackReminderTracking re-arms after a session even while halted', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(3 * MIN);
        expect(onRemind).toHaveBeenCalledTimes(1);

        engine.stopTrackReminder();
        engine.noteTrackReminderTracking(true);
        engine.noteTrackReminderTracking(false);
        engine.startTrackReminder();
        await activeFor(3 * MIN);

        expect(onRemind).toHaveBeenCalledTimes(2);
    });

    it('noteTrackReminderTracking drops the streak', async () => {
        const { engine, onRemind } = await setup();

        await activeFor(MIN + 30_000);
        engine.noteTrackReminderTracking(true);
        engine.noteTrackReminderTracking(false);
        await activeFor(MIN);

        expect(onRemind).not.toHaveBeenCalled();
    });
});
