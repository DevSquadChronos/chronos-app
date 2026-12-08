import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useCreatableProjects from '@/renderer/hooks/use-creatable-projects';

const PROJECTS = [
    { id: 7, name: 'Chronos' },
    { id: 3, name: 'Internal' }
];

function deferred() {
    let resolve;
    const promise = new Promise((res) => {
        resolve = res;
    });

    return { promise, resolve };
}

function setup(initialProps = { slug: 'acme', open: false }) {
    return renderHook(({ slug, open }) => useCreatableProjects(slug, open), { initialProps });
}

describe('useCreatableProjects', () => {
    let list;

    beforeEach(() => {
        list = vi.fn().mockResolvedValue({ ok: true, projects: PROJECTS });
        window.api = { projects: { list } };
    });

    afterEach(() => {
        cleanup();
        delete window.api;
    });

    it('does not fetch while the window is closed', () => {
        setup();

        expect(list).not.toHaveBeenCalled();
    });

    it('loads the projects when the window opens', async () => {
        const { result, rerender } = setup();

        rerender({ slug: 'acme', open: true });

        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(result.current.projects).toEqual(PROJECTS);
        expect(list).toHaveBeenCalledWith('acme');
    });

    it('reports an empty list', async () => {
        list.mockResolvedValue({ ok: true, projects: [] });
        const { result } = setup({ slug: 'acme', open: true });

        await waitFor(() => expect(result.current.status).toBe('empty'));
    });

    it('reports a failure and retries on demand', async () => {
        list.mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } });
        const { result } = setup({ slug: 'acme', open: true });

        await waitFor(() => expect(result.current.status).toBe('error'));

        act(() => result.current.retry());

        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(list).toHaveBeenCalledTimes(2);
    });

    it('fetches again each time the window reopens', async () => {
        const { result, rerender } = setup({ slug: 'acme', open: true });
        await waitFor(() => expect(result.current.status).toBe('ready'));

        rerender({ slug: 'acme', open: false });
        rerender({ slug: 'acme', open: true });

        await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    });

    it('ignores an answer that arrives after the window closed', async () => {
        const pending = deferred();
        list.mockReturnValueOnce(pending.promise);
        const { result, rerender } = setup({ slug: 'acme', open: true });

        rerender({ slug: 'acme', open: false });
        await act(async () => pending.resolve({ ok: true, projects: PROJECTS }));

        expect(result.current.projects).toEqual([]);
    });

    it('ignores an answer for the previous organization', async () => {
        const pending = deferred();
        list.mockReturnValueOnce(pending.promise).mockResolvedValue({
            ok: true,
            projects: [{ id: 9, name: 'Other' }]
        });
        const { result, rerender } = setup({ slug: 'acme', open: true });

        rerender({ slug: 'other', open: true });
        await waitFor(() => expect(result.current.status).toBe('ready'));
        await act(async () => pending.resolve({ ok: true, projects: PROJECTS }));

        expect(result.current.projects).toEqual([{ id: 9, name: 'Other' }]);
    });
});
