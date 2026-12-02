import { describe, expect, it } from 'vitest';
import en from '@/renderer/locales/en.json';
import es from '@/renderer/locales/es.json';
import pt from '@/renderer/locales/pt.json';

const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatKeys(object, prefix = '') {
    return Object.entries(object).flatMap(([key, value]) =>
        value && typeof value === 'object'
            ? flatKeys(value, `${prefix}${key}.`)
            : [`${prefix}${key}`]
    );
}

describe('renderer locale parity', () => {
    it('keeps the translated languages at full key parity', () => {
        expect(flatKeys(pt).sort()).toEqual(flatKeys(es).sort());
    });

    it('limits English to the plural keys', () => {
        // Natural keys: the English source text is the key, so i18next returns
        // it as-is for non-plural strings and en.json only carries the plural
        // families, whose singular form can't be derived from the key alone.
        expect(flatKeys(en).sort()).toEqual(
            flatKeys(pt)
                .filter((key) => PLURAL.test(key))
                .sort()
        );
    });
});
