import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PinButton from '@/renderer/components/sidebar/PinButton';

describe('PinButton', () => {
    afterEach(cleanup);

    it('is a plain button labelled for the task it would pin', () => {
        render(<PinButton label="Pin to today: Offline sync" disabled />);

        const button = screen.getByRole('button', { name: 'Pin to today: Offline sync' });

        expect(button).toHaveAttribute('type', 'button');
    });

    it('is disabled and therefore out of the tab order', () => {
        render(<PinButton label="Pin to today: Offline sync" disabled />);

        expect(screen.getByRole('button', { name: 'Pin to today: Offline sync' })).toBeDisabled();
    });
});
