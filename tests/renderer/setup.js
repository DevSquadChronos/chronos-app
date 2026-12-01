import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import i18n from '@/renderer/lib/i18n';

configure({ asyncUtilTimeout: 3000 });

afterEach(async () => {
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
