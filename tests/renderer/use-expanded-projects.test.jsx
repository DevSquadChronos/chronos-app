import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useExpandedProjects from '@/renderer/hooks/use-expanded-projects';

describe('useExpandedProjects', () => {
    it('starts with every project collapsed', () => {
        const { result } = renderHook(() => useExpandedProjects());

        expect(result.current.isExpanded(7)).toBe(false);
    });

    it('opens a project on the first toggle and closes it on the second', () => {
        const { result } = renderHook(() => useExpandedProjects());

        act(() => result.current.toggle(7));
        expect(result.current.isExpanded(7)).toBe(true);

        act(() => result.current.toggle(7));
        expect(result.current.isExpanded(7)).toBe(false);
    });

    it('keeps several projects open at once', () => {
        const { result } = renderHook(() => useExpandedProjects());

        act(() => result.current.toggle(7));
        act(() => result.current.toggle(9));

        expect(result.current.isExpanded(7)).toBe(true);
        expect(result.current.isExpanded(9)).toBe(true);
    });

    it('opens a project on expand without touching the others', () => {
        const { result } = renderHook(() => useExpandedProjects());

        act(() => result.current.toggle(7));
        act(() => result.current.expand(9));

        expect(result.current.isExpanded(7)).toBe(true);
        expect(result.current.isExpanded(9)).toBe(true);
    });

    it('commits no update when expanding a project that is already open', () => {
        const { result } = renderHook(() => useExpandedProjects());

        act(() => result.current.expand(7));
        const afterOpen = result.current;

        act(() => result.current.expand(7));

        expect(result.current).toBe(afterOpen);
        expect(result.current.isExpanded(7)).toBe(true);
    });

    it('keeps toggle and expand stable across renders', () => {
        const { result } = renderHook(() => useExpandedProjects());
        const { toggle, expand } = result.current;

        act(() => result.current.toggle(7));

        expect(result.current.toggle).toBe(toggle);
        expect(result.current.expand).toBe(expand);
    });
});
