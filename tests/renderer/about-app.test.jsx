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
            openLicense: vi.fn().mockResolvedValue({ ok: true }),
            openSource: vi.fn().mockResolvedValue({ ok: true }),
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
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        await act(async () => {
            await i18n.changeLanguage('en');
        });
    });

    afterEach(() => {
        cleanup();
        delete window.api;
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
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

    it('reports its height to main when its size changes', async () => {
        const about = mockApi();
        await renderAbout();

        act(() => resizeCallback?.([{ target: document.body }]));

        await waitFor(() => expect(about.setHeight).toHaveBeenCalled());
        expect(Number.isInteger(about.setHeight.mock.calls.at(-1)[0])).toBe(true);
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
    ])('runs %s through the bridge and survives a failure', async (label, method) => {
        const about = mockApi({
            [method]: vi.fn().mockResolvedValue({ ok: false, error: { code: 'unknown_error' } })
        });
        await renderAbout();

        const button = screen.getByRole('button', { name: label });

        expect(button.tagName).toBe('BUTTON');
        expect(button).not.toHaveAttribute('href');

        fireEvent.click(button);

        await waitFor(() => expect(about[method]).toHaveBeenCalledTimes(1));
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
    });

    it('survives a rejected open call', async () => {
        const about = mockApi({ openSource: vi.fn().mockRejectedValue(new Error('boom')) });
        await renderAbout();

        fireEvent.click(screen.getByRole('button', { name: 'Source code' }));

        await waitFor(() => expect(about.openSource).toHaveBeenCalledTimes(1));
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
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

    it('stays usable when the info request fails', async () => {
        mockApi({ getInfo: vi.fn().mockRejectedValue(new Error('boom')) });

        render(<AboutApp />);

        await waitFor(() => expect(window.api.about.getInfo).toHaveBeenCalledTimes(1));
        expect(screen.getByRole('dialog', { name: 'About Chronos' })).toBeInTheDocument();
        expect(document.body.textContent).not.toContain('undefined');
    });
});
