import { describe, expect, it, vi } from 'vitest';
import { LOGO_GAP, withLogoGap } from '@/main/native/tray/title';

vi.mock('electron', () => ({}));

describe('tray title gap', () => {
    it('puts a gap between the logo and the task name', () => {
        expect(withLogoGap('Offline sync · 00:05')).toBe(`${LOGO_GAP}Offline sync · 00:05`);
    });

    it('keeps an empty title empty so the idle logo stays centered', () => {
        expect(withLogoGap('')).toBe('');
    });

    it('is a single whitespace character that is not a regular space', () => {
        expect(LOGO_GAP).toHaveLength(1);
        expect(LOGO_GAP.trim()).toBe('');
        expect(LOGO_GAP).not.toBe(' ');
    });
});
