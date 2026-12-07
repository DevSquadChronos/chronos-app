import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import i18n from '@/renderer/lib/i18n';

configure({ asyncUtilTimeout: 3000 });

// The renderer project runs with isolate:false, so the i18n singleton is shared
// across test files. A test that switches language must not leak into the next one.
afterEach(async () => {
    try {
        localStorage.removeItem('chronos-language');
    } catch {}

    if (i18n.language !== 'en') {
        await i18n.changeLanguage('en');
    }
});

// jsdom keeps the stylesheet of every <style> a component injected (Radix ScrollArea adds one per
// mount) in document.styleSheets after the element is removed, and the runner shares one document
// (isolate:false). getComputedStyle, which every role query calls, matches against all of them, so
// the suite slows down with each test. Dropping the sheets whose owner is gone keeps it flat.
const jsdomImpl = Object.getOwnPropertySymbols(document).find(
    (symbol) => symbol.description === 'impl'
);

afterEach(() => {
    if (!jsdomImpl) {
        return;
    }

    // Walks backwards because removing a sheet shifts the live list under a forward loop.
    for (let index = document.styleSheets.length - 1; index >= 0; index--) {
        const sheet = document.styleSheets[index];

        if (!sheet.ownerNode?.isConnected) {
            document[jsdomImpl].styleSheets._remove(sheet[jsdomImpl]);
        }
    }
});

if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
}

if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = () => {};
}
