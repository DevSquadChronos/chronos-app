import { describe, expect, it, vi } from 'vitest';
import { translate } from '@/main/i18n';
import { en } from '@/main/i18n/en';
import { es } from '@/main/i18n/es';
import { pt } from '@/main/i18n/pt';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/dtt-app-test-i18n' } }));

describe('main i18n', () => {
    it('interpolates named params', () => {
        expect(translate('en', 'tray.moreCount', { count: 3 })).toBe('More… (3)');
        expect(translate('pt', 'tray.moreCount', { count: 3 })).toBe('Mais… (3)');
        expect(translate('es', 'tray.moreCount', { count: 3 })).toBe('Más… (3)');
    });

    it('selects singular and plural forms by count', () => {
        expect(translate('en', 'confirm.blocked.detail', { count: 1 })).toContain(
            '1 unsynced item '
        );
        expect(translate('en', 'confirm.blocked.detail', { count: 2 })).toContain(
            '2 unsynced items'
        );
        expect(translate('pt', 'confirm.blocked.detail', { count: 1 })).toContain(
            '1 item não sincronizado'
        );
        expect(translate('pt', 'confirm.blocked.detail', { count: 3 })).toContain(
            '3 itens não sincronizados'
        );
    });

    it('falls back to English then to the key', () => {
        expect(translate('pt', 'tray.openChronos')).toBe('Abrir Chronos');
        expect(translate('es', 'tray.openChronos')).toBe('Abrir Chronos');
        expect(translate('en', 'does.not.exist')).toBe('does.not.exist');
    });

    it('leaves an unfilled placeholder intact', () => {
        expect(translate('en', 'tray.moreCount')).toBe('More… ({{count}})');
    });

    it('keeps every language at full key parity with English', () => {
        expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
        expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    });
});
