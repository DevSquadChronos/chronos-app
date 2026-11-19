import { DEFAULT_LANGUAGE, getLanguage } from '@/main/services/language';
import type { Language } from '@/main/services/language';
import { en } from './en';
import { es } from './es';
import { pt } from './pt';

export type TranslateParams = Record<string, string | number>;

export type Translate = (key: string, params?: TranslateParams) => string;

const TABLES: Record<Language, Record<string, string>> = { en, pt, es };

function pluralKey(key: string, params?: TranslateParams): string {
    if (params && typeof params.count === 'number') {
        return `${key}_${params.count === 1 ? 'one' : 'other'}`;
    }

    return key;
}

function lookup(language: Language, key: string): string | undefined {
    return TABLES[language][key] ?? TABLES[DEFAULT_LANGUAGE][key];
}

function interpolate(template: string, params?: TranslateParams): string {
    if (!params) {
        return template;
    }

    return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) => {
        const value = params[name];

        return value === undefined ? match : String(value);
    });
}

export function translate(language: Language, key: string, params?: TranslateParams): string {
    const template = lookup(language, pluralKey(key, params)) ?? lookup(language, key) ?? key;

    return interpolate(template, params);
}

export function t(key: string, params?: TranslateParams): string {
    return translate(getLanguage(), key, params);
}
