import { beforeEach, describe, expect, it } from 'vitest';
import base from './data/base.json';
import en from './data/en.json';
import ja from './data/ja.json';
import { buildEmojiSet, withTone } from './data';
import { layoutShelves, moveIndex, visibleRows } from './layout';
import { searchEmojis } from './search';
import { frequentChars, migrateLegacyUsage, readTone, recordUse } from './usage';

const all = () => true;
const english = buildEmojiSet(base, en, en, all);
const japanese = buildEmojiSet(base, ja, en, all);
const find = (query: string, set = japanese, limit = 8) => searchEmojis(set.items, query, limit).map((item) => item.char);

describe('emoji data', () => {
    it('keeps words aligned with every emoji', () => {
        expect(english.byChar.get('🐱')?.label).toBe('cat face');
        expect(japanese.byChar.get('🇯🇵')?.label).toContain('日本');
        expect(en.words.length).toBe(base.flat().length);
        expect(ja.words.length).toBe(base.flat().length);
    });

    it('applies skin tones to single, joined and paired emoji', () => {
        const toned = (char: string, tone: number) => withTone(english.byChar.get(char)!, tone);
        expect(toned('👋', 1)).toBe('👋🏻');
        expect(toned('☝️', 5)).toBe('☝🏿');
        expect(toned('👩‍💻', 3)).toBe('👩🏽‍💻');
        expect(toned('🧑‍🤝‍🧑', 2)).toBe('🧑🏼‍🤝‍🧑🏼');
        expect(toned('👋', 0)).toBe('👋');
        expect(toned('😀', 4)).toBe('😀');
    });

    it('drops versions the device cannot draw and keeps flags searchable only', () => {
        const set = buildEmojiSet(base, en, en, (char) => char !== '🫩' && !/\p{RI}/u.test(char));
        expect(set.byChar.has('🫩')).toBe(false);
        expect(set.groups.at(-1)?.items.some((item) => item.char === '🇯🇵')).toBe(false);
        expect(find('jp', set)).toContain('🇯🇵');
    });
});

describe('emoji search', () => {
    it('finds by shortcode, English and Japanese in either kana', () => {
        expect(find('smile')[0]).toBe('😄');
        expect(find(':+1:')[0]).toBe('👍');
        expect(find('tada')[0]).toBe('🎉');
        expect(find('ねこ')).toEqual(find('ネコ'));
        expect(find('ねこ', japanese, 30)).toContain('🐱');
        expect(find('寿司')[0]).toBe('🍣');
    });

    it('reads the words inside a name when nothing carries it whole', () => {
        expect(find('party_popper')[0]).toBe('🎉');
        expect(find('flag_us')[0]).toBe('🇺🇸');
        expect(find('frog_face')[0]).toBe('🐸');
    });

    it('requires every word and puts frequent emoji first among equals', () => {
        expect(find('red heart', english)[0]).toBe('❤️');
        expect(find('zzzzqq')).toEqual([]);
        expect(searchEmojis(english.items, 'cat', 1, ['🐈'])[0].char).toBe('🐈');
    });
});

describe('emoji usage', () => {
    beforeEach(() => localStorage.clear());

    it('orders by frequency and recency', () => {
        ['🍣', '😀', '😀', '🎉'].forEach(recordUse);
        expect(frequentChars()).toEqual(['😀', '🎉', '🍣']);
    });

    it('carries over what emoji-mart stored, once', () => {
        localStorage.setItem('emoji-mart.frequently', JSON.stringify({ '+1': 5, sushi: 9, disappointed: 2, 'flag-fr': 1, unknown_id: 3 }));
        localStorage.setItem('emoji-mart.skin', '3');
        migrateLegacyUsage(english);
        expect(frequentChars()).toEqual(['🍣', '👍', '😞', '🇫🇷']);
        expect(readTone()).toBe(2);
        expect(localStorage.getItem('emoji-mart.frequently')).toBeNull();
    });
});

describe('emoji layout', () => {
    const items = english.items;
    const shelves = layoutShelves([{ label: 'a', items: items.slice(0, 10) }, { label: 'b', items: items.slice(0, 20) }], 320);

    it('moves across rows and sections', () => {
        expect(moveIndex(shelves, -1, 'ArrowDown')).toBe(0);
        expect(moveIndex(shelves, 1, 'ArrowDown')).toBe(9);
        expect(moveIndex(shelves, 5, 'ArrowDown')).toBe(9);
        expect(moveIndex(shelves, 9, 'ArrowDown')).toBe(11);
        expect(moveIndex(shelves, 11, 'ArrowUp')).toBe(9);
        expect(moveIndex(shelves, 0, 'ArrowUp')).toBe(-1);
        expect(moveIndex(shelves, 29, 'ArrowRight')).toBe(29);
    });

    it('builds only the rows near the viewport', () => {
        const [shelf] = layoutShelves([{ label: 'all', items }], 320);
        expect(visibleRows(shelf, 0, 300).length).toBeLessThan(12);
        expect(visibleRows(shelf, 4000, 300)[0]).toBeGreaterThan(90);
        expect(visibleRows(shelf, 1e6, 300)).toEqual([]);
    });
});
