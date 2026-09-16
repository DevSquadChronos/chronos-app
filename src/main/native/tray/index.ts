import { Tray } from 'electron';
import type { BrowserWindow } from 'electron';
import { getSnapshot, getTracking, pauseTracking, resumeTracking } from '../../services/tracking';
import { applyTrackingSwitch, applyTrackingTransition } from '../../ipc/tracking';
import { setTrayTrackingStateListener } from '../../ipc/tracking-events';
import type { TrackingSnapshot } from '../../../contracts/tracking';
import type { WorkspaceTask } from '../../../contracts/organizations';
import { ICON_STATE, getIcons } from './icons';
import type { IconState } from './icons';
import { noteSessionChange, resetDailyElapsed } from './elapsed';
import { buildTitle } from './title';
import { buildTrayMenu } from './menu';

const TICK_MS = 1000;

let tray: Tray | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let boundGetWindow: (() => BrowserWindow | null) | null = null;

function getWindow(): BrowserWindow | null {
    return boundGetWindow ? boundGetWindow() : null;
}

function stopTicker(): void {
    if (!ticker) return;

    clearInterval(ticker);
    ticker = null;
}

function startTicker(): void {
    if (ticker) return;

    ticker = setInterval(refreshDisplay, TICK_MS);
}

function refreshDisplay(): void {
    if (!tray) return;

    const snapshot = getSnapshot();
    noteSessionChange(snapshot);

    const state: IconState = snapshot ? snapshot.status : ICON_STATE.idle;

    tray.setImage(getIcons()[state]);
    tray.setTitle(buildTitle(snapshot));

    if (state === ICON_STATE.running) {
        startTicker();
    } else {
        stopTicker();
    }
}

function handlePauseResume(snapshot: TrackingSnapshot): void {
    const transition = snapshot.status === 'running' ? pauseTracking : resumeTracking;
    const result = applyTrackingTransition(transition, getWindow);

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

function handleSwitchTask(task: WorkspaceTask, snapshot: TrackingSnapshot): void {
    const session = getTracking();

    if (!session) return;

    const result = applyTrackingSwitch(
        {
            organizationSlug: snapshot.organizationSlug,
            taskId: task.id,
            taskTitle: task.title,
            projectName: task.project.name
        },
        session.memberId,
        getWindow
    );

    if (!result.ok) {
        console.error('[tray] transition failed', result.error.code);
    }

    refreshDisplay();
}

async function showMenu(): Promise<void> {
    if (!tray) return;

    const menu = await buildTrayMenu(getSnapshot(), getWindow, {
        onPauseResume: handlePauseResume,
        onSwitchTask: handleSwitchTask
    });

    tray.popUpContextMenu(menu);
}

export function initTray(windowAccessor: () => BrowserWindow | null): Tray {
    boundGetWindow = windowAccessor;
    tray = new Tray(getIcons().idle);
    tray.setToolTip('Chronos');
    tray.on('click', showMenu);

    setTrayTrackingStateListener(refreshDisplay);
    refreshDisplay();

    return tray;
}

export function destroyTray(): void {
    stopTicker();
    setTrayTrackingStateListener(null);

    if (tray) {
        tray.destroy();
        tray = null;
    }

    boundGetWindow = null;
    resetDailyElapsed();
}
