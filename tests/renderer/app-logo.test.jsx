import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AppLogo from '@/renderer/components/ui/app-logo';

describe('AppLogo', () => {
    afterEach(cleanup);

    it('renders the Chronos wordmark', () => {
        render(<AppLogo variant="white" />);

        expect(screen.getByText('Chronos')).toBeInTheDocument();
    });

    it('uses a dark badge for the colored variant', () => {
        const { container } = render(<AppLogo variant="colored" />);

        expect(container.querySelector('.bg-indigo-800')).toBeInTheDocument();
    });

    it('uses a white badge for the white variant', () => {
        const { container } = render(<AppLogo variant="white" />);

        expect(container.querySelector('.bg-white')).toBeInTheDocument();
    });

    it('merges a custom className onto the root element', () => {
        const { container } = render(<AppLogo variant="white" className="hidden dark:flex" />);

        expect(container.firstChild).toHaveClass('hidden', 'dark:flex');
    });
});
