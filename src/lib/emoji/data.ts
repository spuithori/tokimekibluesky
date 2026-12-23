import baseUrl from './data/base.json?url';
import enUrl from './data/en.json?url';
import jaUrl from './data/ja.json?url';
import koUrl from './data/ko.json?url';
import frUrl from './data/fr.json?url';
import itUrl from './data/it.json?url';
import ruUrl from './data/ru.json?url';
import ptUrl from './data/pt.json?url';
import zhUrl from './data/zh.json?url';
import arUrl from './data/ar.json?url';
import bgUrl from './data/bg.json?url';
import faUrl from './data/fa.json?url';
import { normalize } from './search';
import { createSupportCheck } from './support';
import type { EmojiItem, EmojiSet } from './types';

type Words = { groups: string[]; tones: string[]; words: string[] };

const WORD_URLS: Record<string, string> = { en: enUrl, ja: jaUrl, ko: koUrl, fr: frUrl, it: itUrl, ru: ruUrl, pt: ptUrl, zh: zhUrl, ar: arUrl, bg: bgUrl, fa: faUrl };
const FLAG = /^\p{RI}{2}$/u;
const TONE_MARK = '*';

const loading = new Map<string, Promise<EmojiSet>>();

async function read<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`Failed to load emoji data (${res.status})`);
    }
    return res.json();
}

function toneTemplate(char: string, tone: string): string {
    if (tone !== TONE_MARK) return tone;
    const [first, ...rest] = [...char];
    return `${first}${TONE_MARK}${rest.join('').replace(/^\uFE0F/, '')}`;
}

export function codeOf(name: string): string {
    return name.normalize('NFKD').toLowerCase().replace(/\p{M}|[’'.]/gu, '').replace(/[^\p{L}\p{N}#*]+/gu, '_').replace(/^_|_$/g, '');
}

export function withTone(item: EmojiItem, tone: number): string {
    return tone && item.tone ? item.tone.replaceAll(TONE_MARK, String.fromCodePoint(0x1f3fa + tone)) : item.char;
}

export function buildEmojiSet(base: string[][], own: Words, english: Words, supports: (char: string) => boolean): EmojiSet {
    const versions = new Map<string, boolean>();
    let hasFlags: boolean | undefined;
    let index = -1;

    const items: EmojiItem[] = [];
    const groups = base.map((group, at) => ({
        label: own.groups[at],
        items: group.flatMap((line) => {
            index += 1;
            const [char, aliases = '', tone, version] = line.split('|');

            if (version) {
                if (!versions.has(version)) versions.set(version, supports(char));
                if (!versions.get(version)) return [];
            }

            const [label] = own.words[index].split('|', 1);
            const code = codeOf(english.words[index].split('|', 1)[0]);
            const words = own === english ? own.words[index] : `${own.words[index]} ${english.words[index]}`;
            const item: EmojiItem = {
                id: char,
                char,
                code,
                label,
                text: normalize(`|${[code, ...aliases.split(' ')].filter(Boolean).join('|')}| ${words.replaceAll('|', ' ')}`),
                ...(tone && { tone: toneTemplate(char, tone) }),
            };
            items.push(item);

            if (FLAG.test(char)) {
                hasFlags ??= supports(char);
                if (!hasFlags) return [];
            }
            return [item];
        }),
    }));

    return { groups, items, byChar: new Map(items.map((item) => [item.char, item])), tones: own.tones };
}

export function loadEmojis(locale: string | null | undefined): Promise<EmojiSet> {
    const language = locale?.split('-')[0] ?? 'en';
    const key = language in WORD_URLS ? language : 'en';
    let promise = loading.get(key);

    if (!promise) {
        const english = read<Words>(enUrl);
        promise = Promise.all([read<string[][]>(baseUrl), key === 'en' ? english : read<Words>(WORD_URLS[key]), english])
            .then(([base, own, en]) => buildEmojiSet(base, own, en, createSupportCheck()));
        promise.catch(() => loading.delete(key));
        loading.set(key, promise);
    }

    return promise;
}
