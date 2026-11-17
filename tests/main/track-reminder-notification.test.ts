import { beforeEach, describe, expect, it, vi } from 'vitest';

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
        closed: number;
    }[] = [];
    const support = { value: true };

    class FakeNotification {
        opts: FakeOptions;
        listeners: Record<string, (...args: unknown[]) => void> = {};
        shown = false;
        closed = 0;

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

        close() {
            this.closed += 1;
        }

        static isSupported() {
            return support.value;
        }
    }

    return { notifications, FakeNotification, support };
});

vi.mock('electron', () => ({ Notification: FakeNotification }));

const handlers = {
    onStart: vi.fn(),
    onSnooze: vi.fn(),
    onOpen: vi.fn(),
    onDismiss: vi.fn()
};

async function load() {
    return import('@/main/native/notifications/track-reminder');
}

async function show() {
    const { showTrackReminderNotification } = await load();

    showTrackReminderNotification(handlers);

    return notifications.at(-1)!;
}

function expectCalled(name: keyof typeof handlers) {
    for (const [key, handler] of Object.entries(handlers)) {
        expect(handler).toHaveBeenCalledTimes(key === name ? 1 : 0);
    }
}

describe('track reminder notification', () => {
    beforeEach(() => {
        vi.resetModules();
        notifications.length = 0;
        support.value = true;
        for (const handler of Object.values(handlers)) handler.mockReset();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('shows the friendly copy with Start tracking and Snooze, and no sound override', async () => {
        const notification = await show();

        expect(notification.opts).toEqual({
            title: 'Not tracking time?',
            body: "You're working, but no timer is running.",
            actions: [
                { type: 'button', text: 'Start tracking' },
                { type: 'button', text: 'Snooze' }
            ]
        });
        expect(notification.opts).not.toHaveProperty('silent');
        expect(notification.opts).not.toHaveProperty('sound');
        expect(notification.shown).toBe(true);
    });

    it('routes action 0 to start and action 1 to snooze', async () => {
        (await show()).listeners.action({ actionIndex: 0 });
        expectCalled('onStart');

        handlers.onStart.mockReset();
        (await show()).listeners.action({ actionIndex: 1 });
        expectCalled('onSnooze');
    });

    it('routes a click to open and a close to dismiss', async () => {
        (await show()).listeners.click();
        expectCalled('onOpen');

        handlers.onOpen.mockReset();
        (await show()).listeners.close({ reason: 'userCanceled' });
        expectCalled('onDismiss');
    });

    it('treats a close without a reason as dismiss', async () => {
        (await show()).listeners.close();

        expectCalled('onDismiss');
    });

    it('keeps a timed-out notification actionable from the notification center', async () => {
        const notification = await show();

        notification.listeners.close({ reason: 'timedOut' });
        for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();

        notification.listeners.action({ actionIndex: 1 });
        expectCalled('onSnooze');
    });

    it('closes a timed-out notification when replaced', async () => {
        const first = await show();

        first.listeners.close({ reason: 'timedOut' });
        await show();

        expect(first.closed).toBe(1);
    });

    it('ignores an unknown action index', async () => {
        const notification = await show();

        notification.listeners.action({ actionIndex: 5 });
        for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();

        notification.listeners.click();
        expectCalled('onOpen');
    });

    it('logs a failed show and reports nothing', async () => {
        const notification = await show();

        notification.listeners.failed({}, 'denied');

        expect(console.warn).toHaveBeenCalledWith('[track-reminder] notification failed', 'denied');
        notification.listeners.click();
        for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
    });

    it('reports one outcome per notification', async () => {
        const notification = await show();

        notification.listeners.action({ actionIndex: 0 });
        notification.listeners.close({});
        notification.listeners.click();

        expectCalled('onStart');
    });

    it('closes the previous notification silently when a new one is shown', async () => {
        const first = await show();
        const second = await show();

        expect(first.closed).toBe(1);
        expect(second.closed).toBe(0);

        first.listeners.close({});

        for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
    });

    it('closes without reporting anything on closeTrackReminderNotification', async () => {
        const notification = await show();
        const { closeTrackReminderNotification } = await load();

        closeTrackReminderNotification();
        notification.listeners.close({});
        closeTrackReminderNotification();

        expect(notification.closed).toBe(1);
        for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
    });

    it('logs and shows nothing when notifications are unsupported', async () => {
        support.value = false;

        const { showTrackReminderNotification } = await load();

        showTrackReminderNotification(handlers);

        expect(notifications).toHaveLength(0);
        expect(console.warn).toHaveBeenCalledWith('[track-reminder] OS notifications unsupported');
    });
});
