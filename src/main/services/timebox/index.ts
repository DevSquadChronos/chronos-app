import type { Timebox } from '@/contracts/timebox';
import { clearTimeboxCache, patchCachedTimebox } from './cache';
import { forgetFiredForTask, reevaluate, stopTimeboxMonitor } from './monitor';
import { clearForTask, deleteStore } from './shown-store';

export function applySavedTimebox(organizationSlug: string, timebox: Timebox): void {
    patchCachedTimebox(organizationSlug, timebox.taskId, timebox);
    clearForTask(organizationSlug, timebox.taskId);
    forgetFiredForTask(organizationSlug, timebox.taskId);
    reevaluate();
}

export function applyRemovedTimebox(organizationSlug: string, taskId: number): void {
    patchCachedTimebox(organizationSlug, taskId, null);
    clearForTask(organizationSlug, taskId);
    forgetFiredForTask(organizationSlug, taskId);
    reevaluate();
}

export function forgetTimeboxState(): void {
    stopTimeboxMonitor();
    clearTimeboxCache();
    deleteStore();
}
