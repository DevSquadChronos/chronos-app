import { describe, expect, it } from 'vitest';
import en from '@/renderer/locales/en.json';
import es from '@/renderer/locales/es.json';
import pt from '@/renderer/locales/pt.json';

function flatKeys(object, prefix = '') {
    return Object.entries(object).flatMap(([key, value]) =>
        value && typeof value === 'object'
            ? flatKeys(value, `${prefix}${key}.`)
            : [`${prefix}${key}`]
    );
}

describe('renderer locale parity', () => {
    const english = flatKeys(en).sort();

    it.each([
        ['pt', pt],
        ['es', es]
    ])('keeps %s at full key parity with English', (_language, table) => {
        expect(flatKeys(table).sort()).toEqual(english);
    });
});
