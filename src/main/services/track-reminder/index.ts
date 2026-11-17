import { powerMonitor } from 'electron';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import {
    consumeTrackReminderSignal,
    startIdleSidecar,
    stopIdleSidecar
} from '@/main/services/idle-sidecar';
import { readSession } from '@/main/services/storage';
import { getTracking } from '@/main/services/tracking';
import { POLL_MS } from '@/main/constants/track-reminder';
import type {
    ReminderStreak,
    TrackReminderDeps,
    TrackReminderState
} from '@/main/types/track-reminder';
import {
    advanceStreak,
    canRemind,
    dismiss,
    emptyStreak,
    recordShown,
    snooze,
    streakComplete
} from './policy';
import { forgetReminderState, readReminderState, writeReminderState } from './state';
import { isTrackReminderEnabled, onTrackReminderEnabledChange } from './settings';

let deps: TrackReminderDeps | null = null;
let wanted = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let streak: ReminderStreak = emptyStreak();
let locked = false;
let state: TrackReminderState | null = null;
let settingSubscribed = false;
let powerListenersAttached = false;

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
    streak = emptyStreak();
}

function unlockAndReset(): void {
    locked = false;
    streak = emptyStreak();
}

function resetStreak(): void {
    streak = emptyStreak();
}

function attachPowerListeners(): void {
    if (powerListenersAttached) return;

    powerMonitor.on('lock-screen', lockAndReset);
    powerMonitor.on('suspend', resetStreak);
    powerMonitor.on('unlock-screen', unlockAndReset);
    powerListenersAttached = true;
}

function detachPowerListeners(): void {
    if (!powerListenersAttached) return;

    powerMonitor.off('lock-screen', lockAndReset);
    powerMonitor.off('suspend', resetStreak);
    powerMonitor.off('unlock-screen', unlockAndReset);
    powerListenersAttached = false;
}

function fire(): void {
    streak = emptyStreak();
    recordReminderShown();
    console.info('[track-reminder] fired');

    try {
        deps?.onRemind();
    } catch (error) {
        console.error('[track-reminder] remind handler failed', error);
    }
}

function poll(): void {
    const signal = consumeTrackReminderSignal();
    const now = Date.now();

    if (locked || getTracking() !== null || getActiveOrganizationSlug() === null) {
        streak = emptyStreak();
        return;
    }

    streak = advanceStreak(streak, Math.min(signal.mouseIdleMs, signal.keyboardIdleMs), now);

    if (!streakComplete(streak, now)) return;
    if (!canRemind(currentState(), now)) return;

    if (readSession() === null) {
        streak = emptyStreak();
        return;
    }

    fire();
}

function run(): void {
    if (pollTimer !== null) return;

    startIdleSidecar('track-reminder');
    consumeTrackReminderSignal();
    streak = emptyStreak();
    locked = false;
    attachPowerListeners();
    pollTimer = setInterval(poll, POLL_MS);
    console.info('[track-reminder] watching');
}

function halt(): void {
    if (pollTimer === null) return;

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
        onTrackReminderEnabledChange(apply);
    }

    apply();
}

export function stopTrackReminder(): void {
    wanted = false;
    halt();
}

export function resetTrackReminderStreak(): void {
    resetStreak();
}

export function recordReminderShown(): void {
    saveState(recordShown(currentState(), Date.now()));
}

export function snoozeTrackReminder(): void {
    saveState(snooze(currentState(), Date.now()));
}

export function dismissTrackReminder(): void {
    saveState(dismiss(currentState(), Date.now()));
}

export function forgetTrackReminderState(): void {
    state = null;
    forgetReminderState();
}

export { configureTrackReminderStart, startFromTrackReminder } from './start';
