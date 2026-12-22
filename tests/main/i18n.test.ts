import { describe, expect, it, vi } from 'vitest';
import { translate } from '@/main/i18n';
import { en } from '@/main/i18n/en';
import { es } from '@/main/i18n/es';
import { pt } from '@/main/i18n/pt';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/chronos-app-test-i18n' } }));

describe('main i18n', () => {
    const BLOCKED_DETAIL =
        "{{count}} unsynced items couldn't be sent to the server. Check your connection and try again — signing out now would risk losing them.";

    it('interpolates named params', () => {
        expect(translate('en', 'More… ({{count}})', { count: 3 })).toBe('More… (3)');
        expect(translate('pt', 'More… ({{count}})', { count: 3 })).toBe('Mais… (3)');
        expect(translate('es', 'More… ({{count}})', { count: 3 })).toBe('Más… (3)');
    });

    it('selects singular and plural forms by count', () => {
        expect(translate('en', BLOCKED_DETAIL, { count: 1 })).toContain('1 unsynced item ');
        expect(translate('en', BLOCKED_DETAIL, { count: 2 })).toContain('2 unsynced items');
        expect(translate('pt', BLOCKED_DETAIL, { count: 1 })).toContain('1 item não sincronizado');
        expect(translate('pt', BLOCKED_DETAIL, { count: 3 })).toContain(
            '3 itens não sincronizados'
        );
    });

    it('falls back to English then to the key', () => {
        expect(translate('pt', 'Open Chronos')).toBe('Abrir Chronos');
        expect(translate('es', 'Open Chronos')).toBe('Abrir Chronos');
        expect(translate('en', 'does.not.exist')).toBe('does.not.exist');
    });

    it('leaves an unfilled placeholder intact', () => {
        expect(translate('en', 'More… ({{count}})')).toBe('More… ({{count}})');
    });

    it('keeps every language at full key parity with English', () => {
        expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
        expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    });
});
