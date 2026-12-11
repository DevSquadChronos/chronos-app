const MARKER = Symbol('syntheticMenuOpen');

export function dispatchMenuOpenKeydown(target) {
    if (!target) {
        return;
    }

    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
    event[MARKER] = true;
    target.dispatchEvent(event);
}

export function isSyntheticMenuOpenEvent(event) {
    return event[MARKER] === true;
}
