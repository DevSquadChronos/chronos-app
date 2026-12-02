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
