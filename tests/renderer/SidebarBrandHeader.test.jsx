import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SidebarBrandHeader from '@/renderer/components/sidebar/SidebarBrandHeader';

describe('SidebarBrandHeader', () => {
    afterEach(cleanup);

    it('shows the Chronos brand mark', () => {
        render(<SidebarBrandHeader />);

        expect(screen.getByText('Chronos')).toBeInTheDocument();
    });
});
