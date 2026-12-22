import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AboutApp from '@/renderer/components/about/AboutApp';
import i18n from '@/renderer/lib/i18n';
import { LANGUAGE_STORAGE_KEY } from '@/renderer/lib/locale';

const INFO = { version: '1.4.0', year: 2027 };

let resizeCallback = null;

function mockApi(overrides = {}) {
    window.api = {
        about: {
            getInfo: vi.fn().mockResolvedValue(INFO),
            setHeight: vi.fn().mockResolvedValue(undefined),
            openLicense: vi.fn().mockResolvedValue(undefined),
            openSource: vi.fn().mockResolvedValue(undefined),
            ...overrides
        }
    };

    return window.api.about;
}

async function renderAbout() {
    render(<AboutApp />);
    await screen.findByText('Version 1.4.0');
}

describe('AboutApp (DTT-374)', () => {
    beforeEach(async () => {
        resizeCallback = null;
        globalThis.ResizeObserver = class {
            constructor(callback) {
                resizeCallback = callback;
            }
            observe() {}
            unobserve() {}
            disconnect() {}
        };
        window.close = vi.fn();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        await act(async () => {
            await i18n.changeLanguage('en');
        });
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        vi.restoreAllMocks();
    });

    it('shows the logo, name, version, DevSquad credit and the license line', async () => {
        mockApi();
        await renderAbout();

        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Chronos logo' })).toBeInTheDocument();
        expect(screen.getByText('Chronos')).toBeInTheDocument();
        expect(screen.getByText('by DevSquad')).toBeInTheDocument();
        expect(
            screen.getByText(
                '© 2027 DevSquad. Source available under Apache 2.0 with the Commons Clause.'
            )
        ).toBeInTheDocument();
    });

    it('hides the DevSquad logo from assistive technology', async () => {
        mockApi();
        await renderAbout();

        const logo = document.querySelector('img');

        expect(logo).toHaveAttribute('alt', '');
        expect(logo).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows a dash for the version and logs when the info request fails', async () => {
        mockApi({ getInfo: vi.fn().mockRejectedValue(new Error('boom')) });

        render(<AboutApp />);

        await waitFor(() =>
            expect(console.error).toHaveBeenCalledWith(
                '[about] could not load the app info',
                expect.any(Error)
            )
        );
        expect(screen.getByText('—')).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
        expect(document.body.textContent).not.toContain('undefined');
    });

    it('renders without crashing or showing undefined before the info arrives', () => {
        mockApi({ getInfo: vi.fn(() => new Promise(() => {})) });

        render(<AboutApp />);

        expect(screen.getByText('Chronos')).toBeInTheDocument();
        expect(document.body.textContent).not.toContain('undefined');
        expect(document.body.textContent).not.toContain('NaN');
    });

    it('closes the window with the Close button', async () => {
        mockApi();
        await renderAbout();

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(window.close).toHaveBeenCalledTimes(1);
    });

    it('closes the window with Escape', async () => {
        mockApi();
        await renderAbout();

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(window.close).toHaveBeenCalledTimes(1);
    });

    it('reports its height to main, clamped to the bounds main accepts', async () => {
        const about = mockApi();
        await renderAbout();

        act(() => resizeCallback?.([{ target: document.body }]));

        await waitFor(() => expect(about.setHeight).toHaveBeenCalled());
        expect(Number.isInteger(about.setHeight.mock.calls.at(-1)[0])).toBe(true);
    });

    it('clamps an oversized card to 2000', async () => {
        const about = mockApi();
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 5000 });

        await renderAbout();

        await waitFor(() => expect(about.setHeight).toHaveBeenCalledWith(2000));
    });

    it('logs a rejected height report and stays open', async () => {
        const about = mockApi({ setHeight: vi.fn().mockRejectedValue(new Error('range')) });

        await renderAbout();
        act(() => resizeCallback?.([{ target: document.body }]));

        await waitFor(() =>
            expect(console.error).toHaveBeenCalledWith(
                '[about] could not set the window height',
                expect.any(Error)
            )
        );
        expect(about.setHeight).toHaveBeenCalled();
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
    });

    it.each([
        ['pt', 'Sobre o Chronos', 'Versão 1.4.0', 'por DevSquad', 'Fechar', 'Logotipo do Chronos'],
        [
            'es',
            'Acerca de Chronos',
            'Versión 1.4.0',
            'por DevSquad',
            'Cerrar',
            'Logotipo de Chronos'
        ]
    ])('shows every label in %s', async (language, title, version, credit, close, logo) => {
        mockApi();
        await act(async () => {
            await i18n.changeLanguage(language);
        });
        localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
        render(<AboutApp />);

        expect(await screen.findByText(version)).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
        expect(screen.getByText(credit)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: close })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: logo })).toBeInTheDocument();
        expect(screen.getByText(/© 2027 DevSquad\./)).toBeInTheDocument();
    });

    it.each([
        ['View license', 'openLicense'],
        ['Source code', 'openSource']
    ])('runs %s through the bridge', async (label, method) => {
        const about = mockApi();
        await renderAbout();

        const button = screen.getByRole('button', { name: label });

        expect(button.tagName).toBe('BUTTON');
        expect(button).not.toHaveAttribute('href');

        fireEvent.click(button);

        await waitFor(() => expect(about[method]).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each([
        ['View license', 'openLicense', 'Could not open the link. Try again.'],
        ['Source code', 'openSource', 'Could not open the link. Try again.']
    ])('shows an inline error when %s is rejected, and logs it', async (label, method, message) => {
        const cause = new Error('about: could not open the link');
        const about = mockApi({ [method]: vi.fn().mockRejectedValue(cause) });
        await renderAbout();

        fireEvent.click(screen.getByRole('button', { name: label }));

        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expect(console.error).toHaveBeenCalledWith(`[about] ${method} failed`, cause);
        expect(about[method]).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
    });

    it('clears the inline error when the next open succeeds', async () => {
        const openSource = vi
            .fn()
            .mockRejectedValueOnce(new Error('first'))
            .mockResolvedValueOnce(undefined);
        mockApi({ openSource });
        await renderAbout();

        fireEvent.click(screen.getByRole('button', { name: 'Source code' }));
        await screen.findByRole('alert');

        fireEvent.click(screen.getByRole('button', { name: 'Source code' }));

        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });

    it('marks Source code with the external-link arrow only', async () => {
        mockApi();
        await renderAbout();

        expect(
            screen.getByRole('button', { name: 'Source code' }).querySelector('svg')
        ).not.toBeNull();
        expect(
            screen.getByRole('button', { name: 'View license' }).querySelector('svg')
        ).toBeNull();
    });

    it('keeps both actions reachable by keyboard', async () => {
        mockApi();
        await renderAbout();

        for (const name of ['View license', 'Source code']) {
            expect(screen.getByRole('button', { name })).not.toHaveAttribute('tabindex', '-1');
        }
    });

    it('follows the app language for the document language and title', async () => {
        mockApi();
        localStorage.setItem(LANGUAGE_STORAGE_KEY, 'pt');
        render(<AboutApp />);

        await waitFor(() => expect(document.documentElement.lang).toBe('pt'));
        expect(document.title).toBe('Sobre o Chronos');

        await act(async () => {
            await i18n.changeLanguage('en');
        });
    });
});
