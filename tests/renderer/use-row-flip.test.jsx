import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import useRowFlip from '@/renderer/hooks/use-row-flip';

let tops;
let animate;

function List() {
    const flip = useRowFlip();
    const [ids, setIds] = useState(['a', 'b', 'c']);

    return (
        <div ref={flip.ref}>
            {ids.map((id) => (
                <div key={id} data-row-id={id}>
                    {id}
                </div>
            ))}
            <button
                type="button"
                onClick={() => {
                    flip.snapshot('c');
                    tops = { c: 0, a: 40, b: 80, d: 120 };
                    setIds(['c', 'a', 'b', 'd']);
                }}
            >
                move
            </button>
        </div>
    );
}

function mockMotion(reduce) {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: reduce && query.includes('reduce'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {}
    }));
}

describe('useRowFlip', () => {
    beforeEach(() => {
        tops = { a: 0, b: 40, c: 80, d: 120 };
        animate = vi.fn(() => ({ onfinish: null, oncancel: null }));
        Element.prototype.animate = animate;
        Element.prototype.getAnimations = () => [];
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
            return { top: tops[this.getAttribute('data-row-id')] ?? 0 };
        });
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        delete Element.prototype.animate;
        delete Element.prototype.getAnimations;
        delete window.matchMedia;
    });

    it('animates nothing when the system asks for reduced motion', () => {
        mockMotion(true);
        render(<List />);

        act(() => screen.getByRole('button', { name: 'move' }).click());

        expect(animate).not.toHaveBeenCalled();
    });

    it('slides the moved row in with a highlight, shifts the others, and fades in new rows', () => {
        mockMotion(false);
        render(<List />);

        const before = { ...tops };
        act(() => screen.getByRole('button', { name: 'move' }).click());

        const calls = new Map(
            animate.mock.contexts.map((element, index) => [
                element.getAttribute('data-row-id'),
                animate.mock.calls[index]
            ])
        );

        expect(calls.get('c')[0][0].transform).toBe(`translateY(${before.c - 0}px)`);
        expect(calls.get('c')[1].duration).toBe(620);
        expect(calls.get('a')[0][0].transform).toBe(`translateY(${before.a - 40}px)`);
        expect(calls.get('d')[0][0]).toEqual({ opacity: 0 });
    });
});
