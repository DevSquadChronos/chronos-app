import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import '@/renderer/lib/i18n';

configure({ asyncUtilTimeout: 3000 });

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
