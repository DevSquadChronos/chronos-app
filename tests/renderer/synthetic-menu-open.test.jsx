import { describe, expect, it, vi } from 'vitest';
import {
    dispatchMenuOpenKeydown,
    isSyntheticMenuOpenEvent
} from '@/renderer/lib/synthetic-menu-open';

describe('dispatchMenuOpenKeydown', () => {
    it('does nothing without a target', () => {
        expect(() => dispatchMenuOpenKeydown(null)).not.toThrow();
        expect(() => dispatchMenuOpenKeydown(undefined)).not.toThrow();
    });

    it('dispatches a bubbling ArrowDown keydown on the target', () => {
        const target = document.createElement('button');
        const parent = document.createElement('div');
        parent.appendChild(target);
        const listener = vi.fn();
        parent.addEventListener('keydown', listener);

        dispatchMenuOpenKeydown(target);

        expect(listener).toHaveBeenCalledTimes(1);
        const event = listener.mock.calls[0][0];
        expect(event.key).toBe('ArrowDown');
        expect(event.target).toBe(target);
    });

    it('marks the dispatched event as synthetic', () => {
        const target = document.createElement('button');
        let seen;
        target.addEventListener('keydown', (event) => {
            seen = event;
        });

        dispatchMenuOpenKeydown(target);

        expect(isSyntheticMenuOpenEvent(seen)).toBe(true);
    });
});

describe('isSyntheticMenuOpenEvent', () => {
    it('is false for a genuine user keydown', () => {
        const target = document.createElement('button');
        let seen;
        target.addEventListener('keydown', (event) => {
            seen = event;
        });

        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));

        expect(isSyntheticMenuOpenEvent(seen)).toBe(false);
    });

    it('is false for an event that carries no marker at all', () => {
        expect(isSyntheticMenuOpenEvent({})).toBe(false);
    });
});
