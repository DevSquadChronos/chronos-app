export const POPUP_GAP = 4;
export const POPUP_EDGE_MARGIN = 8;

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Size {
    width: number;
    height: number;
}

export function computePopupBounds(trayBounds: Rect, popupSize: Size, workArea: Rect): Rect {
    const height = Math.min(popupSize.height, workArea.height - 2 * POPUP_EDGE_MARGIN);
    const width = Math.min(popupSize.width, workArea.width - 2 * POPUP_EDGE_MARGIN);

    const centeredX = Math.round(trayBounds.x + trayBounds.width / 2 - width / 2);
    const minX = workArea.x + POPUP_EDGE_MARGIN;
    const maxX = workArea.x + workArea.width - width - POPUP_EDGE_MARGIN;

    const belowIcon = trayBounds.y + trayBounds.height + POPUP_GAP;
    const maxY = workArea.y + workArea.height - height - POPUP_EDGE_MARGIN;

    return {
        x: Math.min(Math.max(centeredX, minX), maxX),
        y: Math.min(Math.max(belowIcon, workArea.y), maxY),
        width,
        height
    };
}

export type FlyoutSide = 'left' | 'right';

function flyoutRoom(card: Rect, workArea: Rect): { left: number; right: number } {
    return {
        left: Math.max(0, card.x - workArea.x - POPUP_EDGE_MARGIN),
        right: Math.max(0, workArea.x + workArea.width - POPUP_EDGE_MARGIN - (card.x + card.width))
    };
}

export function pickFlyoutSide(card: Rect, workArea: Rect, maxExtra: number): FlyoutSide {
    const room = flyoutRoom(card, workArea);

    if (room.right >= maxExtra) return 'right';
    if (room.left >= maxExtra) return 'left';

    return room.right >= room.left ? 'right' : 'left';
}

export function computeFlyoutBounds(
    card: Rect,
    columnWidth: number,
    depth: number,
    side: FlyoutSide,
    workArea: Rect
): Rect {
    const room = flyoutRoom(card, workArea)[side];
    const extra = Math.min(depth * columnWidth, room);

    return {
        x: side === 'right' ? card.x : card.x - extra,
        y: card.y,
        width: card.width + extra,
        height: card.height
    };
}
