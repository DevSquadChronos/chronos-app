import { describe, expect, it } from 'vitest';
import {
    computeFlyoutBounds,
    computePopupBounds,
    pickFlyoutSide,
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

describe('flyout geometry', () => {
    const column = 228;
    const card = { x: 562, y: 28, width: 344, height: 400 };

    it('prefers the right side when two columns fit', () => {
        expect(pickFlyoutSide(card, workArea, 2 * column)).toBe('right');
    });

    it('uses the left side when only the left has room for two columns', () => {
        const nearRight = { ...card, x: 1440 - 344 - POPUP_EDGE_MARGIN };

        expect(pickFlyoutSide(nearRight, workArea, 2 * column)).toBe('left');
    });

    it('picks the larger side when neither side fits two columns', () => {
        const narrow = { x: 0, y: 25, width: 700, height: 875 };
        const leftHeavy = { ...card, x: 300 };
        const rightHeavy = { ...card, x: 8 };

        expect(pickFlyoutSide(leftHeavy, narrow, 2 * column)).toBe('left');
        expect(pickFlyoutSide(rightHeavy, narrow, 2 * column)).toBe('right');
    });

    it('widens to the right without moving the card', () => {
        expect(computeFlyoutBounds(card, column, 2, 'right', workArea)).toEqual({
            x: 562,
            y: 28,
            width: 344 + 2 * column,
            height: 400
        });
    });

    it('widens to the left by moving x so the card stays put', () => {
        const bounds = computeFlyoutBounds(card, column, 1, 'left', workArea);

        expect(bounds).toEqual({ x: 562 - column, y: 28, width: 344 + column, height: 400 });
        expect(bounds.x + bounds.width).toBe(card.x + card.width);
    });

    it('returns the card bounds at depth zero', () => {
        expect(computeFlyoutBounds(card, column, 0, 'left', workArea)).toEqual(card);
    });

    it('caps the extra width to the room on the chosen side', () => {
        const nearRight = { ...card, x: 1440 - 344 - POPUP_EDGE_MARGIN };
        const bounds = computeFlyoutBounds(nearRight, column, 2, 'right', workArea);

        expect(bounds.x).toBe(nearRight.x);
        expect(bounds.width).toBe(344);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(
            workArea.x + workArea.width - POPUP_EDGE_MARGIN
        );
    });
});
