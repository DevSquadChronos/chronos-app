import { describe, expect, it } from 'vitest';
import {
    MORNING_END_HOUR,
    RECENT_LIMIT,
    SYSTEM_MESSAGES,
    findSystemMessage,
    pickSystemMessage
} from '@/renderer/lib/system-messages';
import en from '@/renderer/locales/en.json';

const at = (hour, minute = 0) => new Date(2026, 10, 11, hour, minute, 0);
const byCategory = (category) => SYSTEM_MESSAGES.filter((message) => message.category === category);

function chainPicks(count, now) {
    const picks = [];
    const recentIds = [];

    for (let i = 0; i < count; i++) {
        const picked = pickSystemMessage({ now, recentIds: [...recentIds] });

        picks.push(picked);
        recentIds.push(picked.id);

        if (recentIds.length > RECENT_LIMIT) {
            recentIds.shift();
        }
    }

    return picks;
}

describe('system message catalog', () => {
    it('holds 26 messages: 7 morning, 9 motivation, 10 fun', () => {
        expect(SYSTEM_MESSAGES).toHaveLength(26);
        expect(byCategory('morning')).toHaveLength(7);
        expect(byCategory('motivation')).toHaveLength(9);
        expect(byCategory('fun')).toHaveLength(10);
    });

    it('has unique ids, non-empty emoji and a translation for every id', () => {
        const ids = SYSTEM_MESSAGES.map((message) => message.id);

        expect(new Set(ids).size).toBe(ids.length);

        for (const message of SYSTEM_MESSAGES) {
            expect(message.emoji.length).toBeGreaterThan(0);
            expect(message.text.length).toBeGreaterThan(0);
            expect(en[message.text]).toBe(message.text);
        }
    });

    it('carries the English copy from the spec', () => {
        expect(findSystemMessage('morning-coffee-first').text).toBe(
            'Good morning. Coffee first, commits second.'
        );
        expect(findSystemMessage('motivation-got-this').text).toBe(
            "You've got this. One task at a time."
        );
        expect(findSystemMessage('fun-trex').text).toBe(
            'The T. rex had tiny arms and still got things done.'
        );
    });

    it('finds a message by id and returns undefined for an unknown id', () => {
        const [first] = SYSTEM_MESSAGES;

        expect(findSystemMessage(first.id)).toBe(first);
        expect(findSystemMessage('nope')).toBeUndefined();
    });
});

describe('pickSystemMessage', () => {
    it('ends the morning at 12:00', () => {
        expect(MORNING_END_HOUR).toBe(12);
    });

    it('can pick a morning message at 09:00', () => {
        const index = SYSTEM_MESSAGES.indexOf(byCategory('morning')[0]);

        const picked = pickSystemMessage({
            now: at(9),
            random: () => (index + 0.5) / SYSTEM_MESSAGES.length
        });

        expect(picked.category).toBe('morning');
    });

    it('treats 00:00 and 11:59 as morning and 12:00 as not', () => {
        const only = (now) =>
            new Set(
                Array.from({ length: 26 }, (_, i) =>
                    pickSystemMessage({ now, random: () => (i + 0.5) / 26 })
                ).map((message) => message.category)
            );

        expect(only(at(0)).has('morning')).toBe(true);
        expect(only(at(11, 59)).has('morning')).toBe(true);
        expect(only(at(12)).has('morning')).toBe(false);
    });

    it.each([12, 15, 23])('never picks a morning message at %i:00', (hour) => {
        for (let i = 0; i < 1000; i++) {
            expect(pickSystemMessage({ now: at(hour) }).category).not.toBe('morning');
        }
    });

    it('picks motivation and fun messages at any hour', () => {
        for (const hour of [3, 15]) {
            const categories = new Set(
                Array.from({ length: 26 }, (_, i) =>
                    pickSystemMessage({ now: at(hour), random: () => (i + 0.5) / 26 })
                ).map((message) => message.category)
            );

            expect(categories.has('motivation')).toBe(true);
            expect(categories.has('fun')).toBe(true);
        }
    });

    it('never repeats any of the previous 5 picks', () => {
        for (const hour of [9, 15]) {
            const picks = chainPicks(200, at(hour));

            picks.forEach((picked, index) => {
                const previous = picks.slice(Math.max(0, index - RECENT_LIMIT), index);

                expect(previous.map((message) => message.id)).not.toContain(picked.id);
            });
        }
    });

    it('excludes every id in recentIds', () => {
        const recentIds = SYSTEM_MESSAGES.slice(0, 5).map((message) => message.id);

        for (let i = 0; i < 200; i++) {
            expect(recentIds).not.toContain(pickSystemMessage({ now: at(9), recentIds }).id);
        }
    });

    it('falls back to an eligible message when every eligible one is recent', () => {
        const recentIds = SYSTEM_MESSAGES.map((message) => message.id);

        const picked = pickSystemMessage({ now: at(15), recentIds });

        expect(picked.category).not.toBe('morning');
    });
});
