import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import SidebarInfoHeader from '@/renderer/components/sidebar/SidebarInfoHeader';

describe('SidebarInfoHeader', () => {
    afterEach(cleanup);

    it('shows the section title and its description', () => {
        render(<SidebarInfoHeader />);

        expect(screen.getByText('Time Tracker')).toBeInTheDocument();
        expect(
            screen.getByText('Track your work without interrupting your workflow.')
        ).toBeInTheDocument();
    });
});
