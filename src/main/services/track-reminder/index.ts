import { powerMonitor } from 'electron';
import { TRACKING_STATUS } from '@/contracts/tracking';
import { localDayKey } from '@/helpers/relative-day';
import { ACTIVITY_WINDOW_MS, AWAY_MS, POLL_MS } from '@/main/constants/track-reminder';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import {
    consumeTrackReminderSignal,
    startIdleSidecar,
    stopIdleSidecar
} from '@/main/services/idle-sidecar';
import { readSession } from '@/main/services/storage';
import { getTracking } from '@/main/services/tracking';
import type {
    ReminderStreak,
    TrackReminderDeps,
    TrackReminderState
} from '@/main/types/track-reminder';
import { forgetPendingPreferences } from './pending';
import { advanceStreak, canRemind, disarm, emptyStreak, rearm, streakComplete } from './policy';
import {
    getTrackReminderSettings,
    isTrackReminderEnabled,
    onTrackReminderSettingsChange
} from './settings';
import { forgetReminderState, readReminderState, writeReminderState } from './state';

let deps: TrackReminderDeps | null = null;
let wanted = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let streak: ReminderStreak = emptyStreak();
let locked = false;
let state: TrackReminderState | null = null;
let settingSubscribed = false;
let powerListenersAttached = false;
let trackingActive: boolean | null = null;
let awayPending = false;

function currentState(): TrackReminderState {
    state ??= readReminderState(Date.now());

    return state;
}

function saveState(next: TrackReminderState): void {
    state = next;
    writeReminderState(next);
}

function lockAndReset(): void {
    locked = true;
    awayPending = true;
    streak = emptyStreak();
}

function unlockAndReset(): void {
    locked = false;
    streak = emptyStreak();
}

function resetStreak(): void {
    streak = emptyStreak();
}

function suspendAndReset(): void {
    awayPending = true;
    streak = emptyStreak();
}

function attachPowerListeners(): void {
    if (powerListenersAttached) {
        return;
    }

    powerMonitor.on('lock-screen', lockAndReset);
    powerMonitor.on('suspend', suspendAndReset);
    powerMonitor.on('unlock-screen', unlockAndReset);
    powerListenersAttached = true;
}

function detachPowerListeners(): void {
    if (!powerListenersAttached) {
        return;
    }

    powerMonitor.off('lock-screen', lockAndReset);
    powerMonitor.off('suspend', suspendAndReset);
    powerMonitor.off('unlock-screen', unlockAndReset);
    powerListenersAttached = false;
}

function fire(): void {
    streak = emptyStreak();
    saveState(disarm(currentState(), Date.now()));
    console.info('[track-reminder] fired');

    try {
        deps?.onRemind();
    } catch (error) {
        console.error('[track-reminder] remind handler failed', error);
    }
}

function noteTracking(active: boolean): void {
    if (trackingActive === true && !active && !currentState().armed) {
        saveState(rearm(Date.now()));
    }

    if (active !== trackingActive) {
        streak = emptyStreak();
    }

    trackingActive = active;
}

function poll(): void {
    const signal = consumeTrackReminderSignal();
    const now = Date.now();
    const running = getTracking()?.status === TRACKING_STATUS.RUNNING;
    const idleMs = Math.min(signal.mouseIdleMs, signal.keyboardIdleMs);

    noteTracking(running);

    if (running) {
        awayPending = false;
    } else if (idleMs >= AWAY_MS) {
        awayPending = true;
    }

    if (locked || running || getActiveOrganizationSlug() === null) {
        streak = emptyStreak();

        return;
    }

    if (awayPending && idleMs < ACTIVITY_WINDOW_MS) {
        awayPending = false;
        streak = emptyStreak();

        if (!currentState().armed) {
            saveState(rearm(now));
        }
    }

    const current = currentState();

    if (!current.armed && current.day !== localDayKey(new Date(now))) {
        saveState(rearm(now));
        streak = emptyStreak();
    }

    streak = advanceStreak(streak, idleMs, now);

    const thresholdMs = getTrackReminderSettings().firstReminderMinutes * 60_000;

    if (!streakComplete(streak, now, thresholdMs)) {
        return;
    }

    if (!canRemind(currentState(), now)) {
        return;
    }

    if (readSession() === null) {
        streak = emptyStreak();

        return;
    }

    fire();
}

function run(): void {
    if (pollTimer !== null) {
        return;
    }

    startIdleSidecar('track-reminder');
    consumeTrackReminderSignal();
    streak = emptyStreak();
    locked = false;
    awayPending = false;
    attachPowerListeners();
    pollTimer = setInterval(poll, POLL_MS);
    console.info('[track-reminder] watching');
}

function halt(): void {
    if (pollTimer === null) {
        return;
    }

    clearInterval(pollTimer);
    pollTimer = null;
    detachPowerListeners();
    stopIdleSidecar('track-reminder');
    streak = emptyStreak();
    console.info('[track-reminder] stopped');
}

function apply(): void {
    if (wanted && isTrackReminderEnabled()) {
        run();
    } else {
        halt();
    }
}

export function configureTrackReminder(value: TrackReminderDeps): void {
    deps = value;
}

export function startTrackReminder(): void {
    wanted = true;

    if (!settingSubscribed) {
        settingSubscribed = true;
        onTrackReminderSettingsChange(apply);
    }

    apply();
}

export function stopTrackReminder(): void {
    wanted = false;
    halt();
}

export function noteTrackReminderTracking(active: boolean): void {
    noteTracking(active);
    resetStreak();
}

export function forgetTrackReminderState(): void {
    state = null;
    forgetReminderState();
    forgetPendingPreferences();
}
