import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import LanguageCard from '@/renderer/components/settings/LanguageCard';
import i18n from '@/renderer/lib/i18n';
import { LANGUAGE_STORAGE_KEY } from '@/renderer/lib/locale';
import { WithLocale } from './test-utils/providers';

function renderCard() {
    return render(
        <WithLocale>
            <LanguageCard />
        </WithLocale>
    );
}

describe('LanguageCard', () => {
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

    it('renders both language options under the English heading', () => {
        renderCard();

        expect(screen.getByText('Language')).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'English' })).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Português' })).toBeInTheDocument();
    });

    it('selects Português, persists it, and re-renders the heading live', async () => {
        renderCard();

        await act(async () => {
            fireEvent.click(screen.getByRole('radio', { name: 'Português' }));
        });

        expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('pt');
        expect(screen.getByText('Idioma')).toBeInTheDocument();
    });
});
