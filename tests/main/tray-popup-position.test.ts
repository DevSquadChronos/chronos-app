import { describe, expect, it } from 'vitest';
import {
    computePopupBounds,
    POPUP_EDGE_MARGIN,
    POPUP_GAP
} from '@/main/native/tray/popup-position';

const workArea = { x: 0, y: 25, width: 1440, height: 875 };
const size = { width: 300, height: 400 };

describe('computePopupBounds', () => {
    it('centers the popup under the tray icon with the gap below the menu bar', () => {
        const bounds = computePopupBounds({ x: 700, y: 0, width: 24, height: 24 }, size, workArea);

        expect(bounds).toEqual({ x: 562, y: 24 + POPUP_GAP, width: 300, height: 400 });
    });

    it('clamps to the right edge of the work area', () => {
        const bounds = computePopupBounds({ x: 1420, y: 0, width: 24, height: 24 }, size, workArea);

        expect(bounds.x).toBe(workArea.x + workArea.width - size.width - POPUP_EDGE_MARGIN);
    });

    it('clamps to the left edge of the work area', () => {
        const bounds = computePopupBounds({ x: 0, y: 0, width: 24, height: 24 }, size, workArea);

        expect(bounds.x).toBe(workArea.x + POPUP_EDGE_MARGIN);
    });

    it('keeps the popup on a secondary display placed to the right', () => {
        const secondary = { x: 1440, y: 0, width: 1920, height: 1080 };
        const bounds = computePopupBounds(
            { x: 3330, y: 0, width: 24, height: 24 },
            size,
            secondary
        );

        expect(bounds.x).toBe(secondary.x + secondary.width - size.width - POPUP_EDGE_MARGIN);
        expect(bounds.x).toBeGreaterThanOrEqual(secondary.x);
    });

    it('caps the height so the popup never exceeds the work area', () => {
        const bounds = computePopupBounds(
            { x: 700, y: 0, width: 24, height: 24 },
            { width: 300, height: 5000 },
            workArea
        );

        expect(bounds.y + bounds.height).toBeLessThanOrEqual(workArea.y + workArea.height);
        expect(bounds.height).toBe(workArea.height - 2 * POPUP_EDGE_MARGIN);
    });

    it('pulls the popup up when it would run past the bottom of the work area', () => {
        const bounds = computePopupBounds(
            { x: 700, y: 0, width: 24, height: 24 },
            { width: 300, height: 860 },
            workArea
        );

        expect(bounds.y + bounds.height).toBeLessThanOrEqual(
            workArea.y + workArea.height - POPUP_EDGE_MARGIN
        );
    });
});
