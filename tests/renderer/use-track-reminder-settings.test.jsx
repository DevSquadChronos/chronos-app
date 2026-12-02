import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useToasts } from '@/renderer/contexts/ToastProvider';
import useTrackReminderSettings from '@/renderer/hooks/use-track-reminder-settings';
import { WithToasts } from './test-utils/providers';

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });

    return { promise, resolve };
}

const settings = (enabled, firstReminderMinutes = 2) => ({ enabled, firstReminderMinutes });
const ok = (enabled, firstReminderMinutes) => ({
    ok: true,
    settings: settings(enabled, firstReminderMinutes)
});
const fail = { ok: false, error: { code: 'unknown', message: 'x' } };

function setup({ initial = ok(true, 2), setEnabled, setFirstReminderMinutes } = {}) {
    let pushed;
    const unsubscribe = vi.fn();

    window.api = {
        trackReminder: {
            getSettings: vi.fn().mockResolvedValue(initial),
            setEnabled: setEnabled ?? vi.fn(async (value) => ok(value, 2)),
            setFirstReminderMinutes:
                setFirstReminderMinutes ?? vi.fn(async (value) => ok(true, value)),
            onSettingsChanged: vi.fn((cb) => {
                pushed = cb;

                return unsubscribe;
            })
        }
    };

    const hook = renderHook(() => ({ ...useTrackReminderSettings(), toasts: useToasts().toasts }), {
        wrapper: WithToasts
    });

    return { ...hook, unsubscribe, push: (next) => act(() => pushed(next)) };
}

describe('useTrackReminderSettings', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('starts unknown, then reads both stored values', async () => {
        const { result } = setup({ initial: ok(false, 15) });

        expect(result.current.settings).toBeNull();
        await waitFor(() => expect(result.current.settings).toEqual(settings(false, 15)));
    });

    it('follows pushed settings and unsubscribes on unmount', async () => {
        const { result, push, unmount, unsubscribe } = setup();

        await waitFor(() => expect(result.current.settings).toEqual(settings(true, 2)));
        push(settings(false, 30));
        expect(result.current.settings).toEqual(settings(false, 30));

        unmount();
        expect(unsubscribe).toHaveBeenCalled();
    });

    it('updates enabled optimistically and keeps the server value on success', async () => {
        const write = deferred();
        const { result } = setup({ setEnabled: vi.fn(() => write.promise) });

        await waitFor(() => expect(result.current.settings?.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        expect(result.current.settings.enabled).toBe(false);
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(false);

        await act(async () => write.resolve(ok(false, 2)));
        expect(result.current.settings.enabled).toBe(false);
        expect(result.current.toasts).toHaveLength(0);
    });

    it('updates minutes optimistically and keeps the server value on success', async () => {
        const write = deferred();
        const { result } = setup({ setFirstReminderMinutes: vi.fn(() => write.promise) });

        await waitFor(() => expect(result.current.settings).not.toBeNull());
        act(() => {
            result.current.setFirstReminderMinutes(10);
        });
        expect(result.current.settings.firstReminderMinutes).toBe(10);
        expect(window.api.trackReminder.setFirstReminderMinutes).toHaveBeenCalledWith(10);

        await act(async () => write.resolve(ok(true, 10)));
        expect(result.current.settings.firstReminderMinutes).toBe(10);
        expect(result.current.toasts).toHaveLength(0);
    });

    it('rolls back and shows one toast when an enabled write resolves ok: false', async () => {
        const { result } = setup({ setEnabled: vi.fn().mockResolvedValue(fail) });

        await waitFor(() => expect(result.current.settings?.enabled).toBe(true));
        await act(async () => {
            await result.current.setEnabled(false);
        });

        expect(result.current.settings.enabled).toBe(true);
        expect(result.current.toasts).toHaveLength(1);
        expect(result.current.toasts[0].title).toMatch(/couldn't update the reminder/i);
    });

    it('rolls back and shows one toast when a minutes write resolves ok: false', async () => {
        const { result } = setup({ setFirstReminderMinutes: vi.fn().mockResolvedValue(fail) });

        await waitFor(() => expect(result.current.settings).not.toBeNull());
        let settled;
        await act(async () => {
            settled = await result.current.setFirstReminderMinutes(10);
        });

        expect(settled).toBe(2);
        expect(result.current.settings.firstReminderMinutes).toBe(2);
        expect(result.current.toasts).toHaveLength(1);
    });

    it('rolls back and shows a toast when a write throws', async () => {
        const { result } = setup({
            setFirstReminderMinutes: vi.fn().mockRejectedValue(new Error('boom'))
        });

        await waitFor(() => expect(result.current.settings).not.toBeNull());
        await act(async () => {
            await result.current.setFirstReminderMinutes(10);
        });

        expect(result.current.settings.firstReminderMinutes).toBe(2);
        expect(result.current.toasts).toHaveLength(1);
    });

    it('last write wins over an older in-flight write', async () => {
        const first = deferred();
        const second = deferred();
        const { result } = setup({
            setEnabled: vi
                .fn()
                .mockReturnValueOnce(first.promise)
                .mockReturnValueOnce(second.promise)
        });

        await waitFor(() => expect(result.current.settings?.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        await act(async () => second.resolve(ok(true, 2)));
        await act(async () => first.resolve(fail));

        expect(result.current.settings.enabled).toBe(true);
        expect(result.current.toasts).toHaveLength(0);
    });

    it('rolls back to the stored value when two quick writes both fail', async () => {
        const first = deferred();
        const second = deferred();
        const { result } = setup({
            setEnabled: vi
                .fn()
                .mockReturnValueOnce(first.promise)
                .mockReturnValueOnce(second.promise)
        });

        await waitFor(() => expect(result.current.settings?.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        await act(async () => first.resolve(fail));
        await act(async () => second.resolve(fail));

        expect(result.current.settings.enabled).toBe(true);
        expect(result.current.toasts).toHaveLength(1);
    });

    it('rolls back to a value confirmed while the write was in flight', async () => {
        const first = deferred();
        const second = deferred();
        const { result, push } = setup({
            setEnabled: vi
                .fn()
                .mockReturnValueOnce(first.promise)
                .mockReturnValueOnce(second.promise)
        });

        await waitFor(() => expect(result.current.settings?.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        push(settings(false, 2));
        await act(async () => first.resolve(ok(false, 2)));
        await act(async () => second.resolve(fail));

        expect(result.current.settings.enabled).toBe(false);
    });

    it('an enabled write in flight does not cancel a minutes rollback', async () => {
        const enabledWrite = deferred();
        const { result } = setup({
            setEnabled: vi.fn(() => enabledWrite.promise),
            setFirstReminderMinutes: vi.fn().mockResolvedValue(fail)
        });

        await waitFor(() => expect(result.current.settings).not.toBeNull());
        act(() => {
            result.current.setEnabled(false);
        });
        await act(async () => {
            await result.current.setFirstReminderMinutes(10);
        });

        expect(result.current.settings.firstReminderMinutes).toBe(2);
        expect(result.current.settings.enabled).toBe(false);
        expect(result.current.toasts).toHaveLength(1);

        await act(async () => enabledWrite.resolve(ok(false, 2)));
        expect(result.current.settings).toEqual(settings(false, 2));
    });

    it('stays unknown without the bridge and does not crash', async () => {
        window.api = {};
        const { result } = renderHook(() => useTrackReminderSettings());

        await act(async () => {});
        expect(result.current.settings).toBeNull();
    });
});
