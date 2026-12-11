import { useCallback, useLayoutEffect, useRef } from 'react';

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const HIGHLIGHT = 'color-mix(in oklab, var(--color-indigo-400) 20%, transparent)';

function prefersReducedMotion() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function rowsOf(container) {
    return [...container.querySelectorAll('[data-row-id]')];
}

function animateRow(element, from, top, isMoved) {
    if (isMoved && from === undefined) {
        element.animate(
            [
                { opacity: 0, transform: 'translateY(-6px)', backgroundColor: HIGHLIGHT },
                { opacity: 1, transform: 'none', backgroundColor: HIGHLIGHT, offset: 0.5 },
                { opacity: 1, transform: 'none' }
            ],
            { duration: 900, easing: EASE }
        );

        return;
    }

    if (isMoved) {
        element.animate(
            [
                { transform: `translateY(${from - top}px)` },
                { transform: 'none', backgroundColor: HIGHLIGHT, offset: 0.7 },
                { transform: 'none' }
            ],
            { duration: 620, easing: EASE }
        );

        return;
    }

    if (from === undefined) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 240,
            easing: 'cubic-bezier(0, 0, 0.2, 1)'
        });

        return;
    }

    if (Math.abs(from - top) > 0.5) {
        element.animate([{ transform: `translateY(${from - top}px)` }, { transform: 'none' }], {
            duration: 380,
            easing: EASE
        });
    }
}

export default function useRowFlip() {
    const ref = useRef(null);
    const pendingRef = useRef(null);

    const snapshot = useCallback((movedRowId) => {
        const container = ref.current;

        if (!container) {
            return;
        }

        const tops = new Map(
            rowsOf(container).map((element) => [
                element.getAttribute('data-row-id'),
                element.getBoundingClientRect().top
            ])
        );

        pendingRef.current = { tops, movedRowId };
    }, []);

    useLayoutEffect(() => {
        const pending = pendingRef.current;
        const container = ref.current;

        if (!pending) {
            return;
        }

        pendingRef.current = null;

        if (!container || typeof Element.prototype.animate !== 'function') {
            return;
        }

        if (prefersReducedMotion()) {
            return;
        }

        for (const element of rowsOf(container)) {
            const id = element.getAttribute('data-row-id');

            element.getAnimations?.().forEach((animation) => animation.cancel());
            animateRow(
                element,
                pending.tops.get(id),
                element.getBoundingClientRect().top,
                id === pending.movedRowId
            );
        }
    });

    return { ref, snapshot };
}
