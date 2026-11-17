import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import useTrackReminder from '@/renderer/hooks/use-track-reminder';
import { useToasts } from '@/renderer/contexts/ToastProvider';
import { WithToasts } from './test-utils/providers';

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

const ok = (enabled) => ({ ok: true, settings: { enabled } });
const fail = { ok: false, error: { code: 'unknown', message: 'x' } };

function setup({ initial = ok(true), setEnabled } = {}) {
    let pushed;
    const unsubscribe = vi.fn();

    window.api = {
        trackReminder: {
            getSettings: vi.fn().mockResolvedValue(initial),
            setEnabled: setEnabled ?? vi.fn(async (value) => ok(value)),
            onSettingsChanged: vi.fn((cb) => {
                pushed = cb;
                return unsubscribe;
            })
        }
    };

    const hook = renderHook(() => ({ ...useTrackReminder(), toasts: useToasts().toasts }), {
        wrapper: WithToasts
    });

    return { ...hook, unsubscribe, push: (settings) => act(() => pushed(settings)) };
}

describe('useTrackReminder', () => {
    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('starts unknown, then reads the stored value', async () => {
        const { result } = setup({ initial: ok(false) });

        expect(result.current.enabled).toBeNull();
        await waitFor(() => expect(result.current.enabled).toBe(false));
    });

    it('follows pushed settings and unsubscribes on unmount', async () => {
        const { result, push, unmount, unsubscribe } = setup();

        await waitFor(() => expect(result.current.enabled).toBe(true));
        push({ enabled: false });
        expect(result.current.enabled).toBe(false);

        unmount();
        expect(unsubscribe).toHaveBeenCalled();
    });

    it('updates optimistically and keeps the server value on success', async () => {
        const write = deferred();
        const { result } = setup({ setEnabled: vi.fn(() => write.promise) });

        await waitFor(() => expect(result.current.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        expect(result.current.enabled).toBe(false);
        expect(window.api.trackReminder.setEnabled).toHaveBeenCalledWith(false);

        await act(async () => write.resolve(ok(false)));
        expect(result.current.enabled).toBe(false);
        expect(result.current.toasts).toHaveLength(0);
    });

    it('rolls back and shows one toast when the write resolves ok: false', async () => {
        const { result } = setup({ setEnabled: vi.fn().mockResolvedValue(fail) });

        await waitFor(() => expect(result.current.enabled).toBe(true));
        await act(async () => {
            await result.current.setEnabled(false);
        });

        expect(result.current.enabled).toBe(true);
        expect(result.current.toasts).toHaveLength(1);
        expect(result.current.toasts[0].title).toMatch(/couldn't update the reminder/i);
    });

    it('rolls back and shows a toast when the write throws', async () => {
        const { result } = setup({ setEnabled: vi.fn().mockRejectedValue(new Error('boom')) });

        await waitFor(() => expect(result.current.enabled).toBe(true));
        await act(async () => {
            await result.current.setEnabled(false);
        });

        expect(result.current.enabled).toBe(true);
        expect(result.current.toasts).toHaveLength(1);
    });

    it('last click wins over an older in-flight write', async () => {
        const first = deferred();
        const second = deferred();
        const { result } = setup({
            setEnabled: vi
                .fn()
                .mockReturnValueOnce(first.promise)
                .mockReturnValueOnce(second.promise)
        });

        await waitFor(() => expect(result.current.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        await act(async () => second.resolve(ok(true)));
        await act(async () => first.resolve(fail));

        expect(result.current.enabled).toBe(true);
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

        await waitFor(() => expect(result.current.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        await act(async () => first.resolve(fail));
        await act(async () => second.resolve(fail));

        expect(result.current.enabled).toBe(true);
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

        await waitFor(() => expect(result.current.enabled).toBe(true));
        act(() => {
            result.current.setEnabled(false);
        });
        act(() => {
            result.current.setEnabled(true);
        });

        push({ enabled: false });
        await act(async () => first.resolve(ok(false)));
        await act(async () => second.resolve(fail));

        expect(result.current.enabled).toBe(false);
    });

    it('stays unknown without the bridge and does not crash', async () => {
        window.api = {};
        const { result } = renderHook(() => useTrackReminder());

        await act(async () => {});
        expect(result.current.enabled).toBeNull();
    });
});
