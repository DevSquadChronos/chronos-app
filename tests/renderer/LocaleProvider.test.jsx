import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useLocale } from '@/renderer/contexts/LocaleProvider';
import i18n from '@/renderer/lib/i18n';
import { LANGUAGE_STORAGE_KEY } from '@/renderer/lib/locale';
import { WithLocale } from './test-utils/providers';

function Probe() {
    const { language, setLanguage } = useLocale();

    return (
        <>
            <span data-testid="language">{language}</span>
            <button type="button" onClick={() => setLanguage('pt')}>
                pt
            </button>
            <button type="button" onClick={() => setLanguage('fr')}>
                fr
            </button>
        </>
    );
}

function renderProbe() {
    return render(
        <WithLocale>
            <Probe />
        </WithLocale>
    );
}

describe('LocaleProvider', () => {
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

    it('switches language, persists it, and updates i18n', async () => {
        renderProbe();
        expect(screen.getByTestId('language')).toHaveTextContent('en');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'pt' }));
        });

        expect(screen.getByTestId('language')).toHaveTextContent('pt');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt');
        expect(i18n.language).toBe('pt');
    });

    it('ignores an unsupported language', () => {
        renderProbe();

        fireEvent.click(screen.getByRole('button', { name: 'fr' }));

        expect(screen.getByTestId('language')).toHaveTextContent('en');
        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
    });
});
