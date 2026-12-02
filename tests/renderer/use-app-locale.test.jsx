import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import useAppLocale from '@/renderer/hooks/use-app-locale';
import i18n from '@/renderer/lib/i18n';
import { LANGUAGE_STORAGE_KEY } from '@/renderer/lib/locale';

function Probe() {
    useAppLocale();

    return null;
}

describe('useAppLocale', () => {
    beforeEach(async () => {
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        await act(async () => {
            await i18n.changeLanguage('en');
        });
    });

    afterEach(() => {
        cleanup();
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    });

    it('applies the stored language when a matching storage event fires', async () => {
        render(<Probe />);
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'pt');

        await act(async () => {
            window.dispatchEvent(new StorageEvent('storage', { key: LANGUAGE_STORAGE_KEY }));
        });

        expect(i18n.language).toBe('pt');
    });
});
