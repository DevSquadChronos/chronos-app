import { beforeEach, describe, expect, it, vi } from 'vitest';

const { notifications, FakeNotification, support } = vi.hoisted(() => {
    const notifications: {
        opts: { title: string; body: string };
        listeners: Record<string, () => void>;
        shown: boolean;
    }[] = [];
    const support = { value: true };

    class FakeNotification {
        listeners: Record<string, () => void> = {};
        shown = false;

        constructor(public opts: { title: string; body: string }) {
            notifications.push(this);
        }

        on(event: string, cb: () => void) {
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

const { showUpdateRequiredNotification } = await import('@/main/native/notifications/updates');

describe('showUpdateRequiredNotification', () => {
    beforeEach(() => {
        notifications.length = 0;
        support.value = true;
    });

    it('tells the member to update and brings the app forward on click', () => {
        const onOpen = vi.fn();

        showUpdateRequiredNotification({ onOpen });

        expect(notifications).toHaveLength(1);
        expect(notifications[0].opts.title).toBe('Update required');
        expect(notifications[0].shown).toBe(true);

        notifications[0].listeners.click();

        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('shows nothing when the OS does not support notifications', () => {
        support.value = false;

        showUpdateRequiredNotification({ onOpen: vi.fn() });

        expect(notifications).toHaveLength(0);
    });
});
