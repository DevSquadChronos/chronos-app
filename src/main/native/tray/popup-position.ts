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
