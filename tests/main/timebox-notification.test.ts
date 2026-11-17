import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimeboxAlert } from '@/contracts/timebox';

interface FakeOptions {
    title: string;
    body: string;
    actions?: { type: string; text: string }[];
}

const { notifications, FakeNotification, support } = vi.hoisted(() => {
    const notifications: {
        opts: FakeOptions;
        listeners: Record<string, (...args: unknown[]) => void>;
        shown: boolean;
    }[] = [];
    const support = { value: true };

    class FakeNotification {
        opts: FakeOptions;
        listeners: Record<string, (...args: unknown[]) => void> = {};
        shown = false;

        constructor(opts: FakeOptions) {
            this.opts = opts;
            notifications.push(this);
        }

        on(event: string, cb: (...args: unknown[]) => void) {
            this.listeners[event] = cb;

            return this;
        }

        show() {
            this.shown = true;
        }

        static isSupported() {
            return support.value;
        }
    }

    return { notifications, FakeNotification, support };
});

vi.mock('electron', () => ({ Notification: FakeNotification }));

const alert: TimeboxAlert = {
    organizationSlug: 'atlas',
    taskId: 42,
    taskTitle: 'Design system audit',
    kind: 'warning',
    limitSeconds: 5400,
    paused: false
};

const handlers = { onPause: vi.fn(), onResume: vi.fn(), onOpen: vi.fn() };

async function show(value: TimeboxAlert) {
    const { showTimeboxNotification } = await import('@/main/native/notifications/timebox');

    showTimeboxNotification(value, handlers);

    return notifications.at(-1);
}

describe('timebox notification', () => {
    beforeEach(() => {
        notifications.length = 0;
        support.value = true;

        for (const handler of Object.values(handlers)) {
            handler.mockReset();
        }

        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('words the warning and offers Pause while the timer runs', async () => {
        const notification = await show(alert);

        expect(notification?.opts).toEqual({
            title: '10 minutes left',
            body: 'Design system audit · 1h 30m timebox',
            actions: [{ type: 'button', text: 'Pause' }]
        });
        expect(notification?.shown).toBe(true);
    });

    it('words a limit that keeps the timer running', async () => {
        const notification = await show({ ...alert, kind: 'limit' });

        expect(notification?.opts).toMatchObject({
            title: 'Timebox reached',
            body: 'Design system audit · 1h 30m · Timer still running',
            actions: [{ type: 'button', text: 'Pause' }]
        });
    });

    it('offers Resume once the limit paused the timer', async () => {
        const notification = await show({ ...alert, kind: 'limit', paused: true });

        expect(notification?.opts).toMatchObject({
            body: 'Design system audit · 1h 30m · Timer paused',
            actions: [{ type: 'button', text: 'Resume' }]
        });
    });

    it('routes the action to pause or resume for the alert task', async () => {
        (await show(alert))?.listeners.action({}, 0);
        expect(handlers.onPause).toHaveBeenCalledWith(42);

        (await show({ ...alert, kind: 'limit', paused: true }))?.listeners.action({}, 0);
        expect(handlers.onResume).toHaveBeenCalledWith(42);
    });

    it('brings the app forward on click', async () => {
        (await show(alert))?.listeners.click();

        expect(handlers.onOpen).toHaveBeenCalledTimes(1);
    });

    it('releases the notification once it closes and still shows new ones', async () => {
        const closed = await show(alert);

        closed?.listeners.close();
        const next = await show({ ...alert, kind: 'limit' });

        expect(() => next?.listeners.close()).not.toThrow();
        expect(next?.shown).toBe(true);
    });

    it('logs and shows nothing when notifications are unsupported', async () => {
        support.value = false;

        await show(alert);

        expect(notifications).toHaveLength(0);
        expect(console.warn).toHaveBeenCalledWith(
            '[timebox] OS notifications unsupported; dropping',
            'warning'
        );
    });
});
