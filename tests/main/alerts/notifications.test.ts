import { mkdirSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertNotificationPayload } from '@/contracts/alerts';

interface FakeInstance {
    opts: { title: string; body: string };
    listeners: Record<string, (...args: unknown[]) => void>;
}

const { notifications, FakeNotification, DIR } = vi.hoisted(() => {
    const notifications: FakeInstance[] = [];

    class FakeNotification {
        opts: { title: string; body: string };
        listeners: Record<string, (...args: unknown[]) => void> = {};

        constructor(opts: { title: string; body: string }) {
            this.opts = opts;
            notifications.push(this);
        }

        on(event: string, cb: (...args: unknown[]) => void) {
            this.listeners[event] = cb;

            return this;
        }

        show() {}

        static isSupported() {
            return true;
        }
    }

    return { notifications, FakeNotification, DIR: '/tmp/chronos-app-test-alerts-notif' };
});

vi.mock('electron', () => ({ app: { getPath: () => DIR }, Notification: FakeNotification }));

async function loadModule() {
    return import('@/main/native/notifications');
}

const taskPayload: AlertNotificationPayload = {
    id: 'alert-task-1',
    kind: 'hours_on_task',
    title: 'Hourly check-in',
    body: 'You have added 2h to Design system audit.',
    organizationSlug: 'devsquad-rmfl',
    taskId: 42
};

beforeEach(() => {
    notifications.length = 0;
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    vi.resetModules();
});

afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe('showAlertNotification', () => {
    it('fires an OS notification and routes a task kind to onOpenTask', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();
        const onOpenTask = vi.fn();
        const onOpenChronos = vi.fn();

        configureAlertNotifications({ onOpenTask, onOpenChronos });
        showAlertNotification(taskPayload);

        expect(notifications).toHaveLength(1);
        expect(notifications[0].opts).toEqual({
            title: 'Hourly check-in',
            body: 'You have added 2h to Design system audit.'
        });

        notifications[0].listeners.click();

        expect(onOpenTask).toHaveBeenCalledWith({ organizationSlug: 'devsquad-rmfl', taskId: 42 });
        expect(onOpenChronos).not.toHaveBeenCalled();
    });

    it('routes task_estimate to onOpenTask', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();
        const onOpenTask = vi.fn();

        configureAlertNotifications({ onOpenTask, onOpenChronos: vi.fn() });
        showAlertNotification({ ...taskPayload, id: 'est-1', kind: 'task_estimate', taskId: 7 });
        notifications[0].listeners.click();

        expect(onOpenTask).toHaveBeenCalledWith({ organizationSlug: 'devsquad-rmfl', taskId: 7 });
    });

    it('routes idle_time to onOpenChronos', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();
        const onOpenTask = vi.fn();
        const onOpenChronos = vi.fn();

        configureAlertNotifications({ onOpenTask, onOpenChronos });
        showAlertNotification({
            id: 'idle-1',
            kind: 'idle_time',
            title: 'Too much idle time',
            body: 'Idle is 22% of today.',
            organizationSlug: 'devsquad-rmfl'
        });
        notifications[0].listeners.click();

        expect(onOpenChronos).toHaveBeenCalledWith('devsquad-rmfl');
        expect(onOpenTask).not.toHaveBeenCalled();
    });

    it('routes suspicious_command to onOpenChronos', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();
        const onOpenTask = vi.fn();
        const onOpenChronos = vi.fn();

        configureAlertNotifications({ onOpenTask, onOpenChronos });
        showAlertNotification({
            id: 'suspicious-activity-event:42',
            kind: 'suspicious_command',
            title: 'Suspicious command detected',
            body: 'Ana Souza ran a suspicious command: Administrator privileges gained.',
            organizationSlug: 'devsquad-rmfl'
        });
        notifications[0].listeners.click();

        expect(onOpenChronos).toHaveBeenCalledWith('devsquad-rmfl');
        expect(onOpenTask).not.toHaveBeenCalled();
    });

    it('does not fire a second notification for a duplicate id', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();

        configureAlertNotifications({ onOpenTask: vi.fn(), onOpenChronos: vi.fn() });
        showAlertNotification(taskPayload);
        showAlertNotification(taskPayload);

        expect(notifications).toHaveLength(1);
    });

    it('ignores a click before the handlers are configured', async () => {
        const { showAlertNotification } = await loadModule();

        showAlertNotification(taskPayload);

        expect(() => notifications[0].listeners.click()).not.toThrow();
    });

    it('opens Chronos instead of a task when the payload has no task id', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();
        const onOpenTask = vi.fn();
        const onOpenChronos = vi.fn();

        configureAlertNotifications({ onOpenTask, onOpenChronos });
        showAlertNotification({ ...taskPayload, id: 'no-task', taskId: undefined });
        notifications[0].listeners.click();

        expect(onOpenTask).not.toHaveBeenCalled();
        expect(onOpenChronos).toHaveBeenCalledWith('devsquad-rmfl');
    });

    it('keeps the notification until it closes so it is not garbage collected', async () => {
        const { configureAlertNotifications, showAlertNotification } = await loadModule();

        configureAlertNotifications({ onOpenTask: vi.fn(), onOpenChronos: vi.fn() });
        showAlertNotification(taskPayload);

        expect(notifications[0].listeners.close).toBeTypeOf('function');
        expect(() => notifications[0].listeners.close()).not.toThrow();
    });

    it('logs the kind when the OS notification fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { configureAlertNotifications, showAlertNotification } = await loadModule();

        configureAlertNotifications({ onOpenTask: vi.fn(), onOpenChronos: vi.fn() });
        showAlertNotification(taskPayload);
        notifications[0].listeners.failed({}, 'not authorized');

        expect(warn).toHaveBeenCalledWith(
            '[alerts] OS notification failed',
            'hours_on_task',
            'not authorized'
        );
        warn.mockRestore();
    });

    it('skips when OS notifications are unsupported', async () => {
        const spy = vi.spyOn(FakeNotification, 'isSupported').mockReturnValue(false);
        const { configureAlertNotifications, showAlertNotification } = await loadModule();

        configureAlertNotifications({ onOpenTask: vi.fn(), onOpenChronos: vi.fn() });
        showAlertNotification(taskPayload);

        expect(notifications).toHaveLength(0);
        spy.mockRestore();
    });
});
