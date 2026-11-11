import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import SectionHeading from '@/renderer/components/sidebar/SectionHeading';

describe('SectionHeading', () => {
    afterEach(cleanup);

    it('renders the title as a level-two heading', () => {
        render(<SectionHeading title="Recently timed" />);

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Recently timed');
    });

    it('shows the meta text next to the title', () => {
        render(<SectionHeading title="Projects" meta="· 5" />);

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Projects· 5');
    });

    it('renders the action outside the heading', () => {
        render(<SectionHeading title="Today" action={<button type="button">Act</button>} />);

        expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2 })).not.toHaveTextContent('Act');
    });

    it('draws a hairline above the heading only when asked (DTT-204)', () => {
        const { container, rerender } = render(<SectionHeading title="Today" />);

        expect(container.firstChild).not.toHaveClass('border-t');

        rerender(<SectionHeading title="Projects" rule />);

        expect(container.firstChild).toHaveClass('border-t');
    });
});
