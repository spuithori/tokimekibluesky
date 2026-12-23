import type { EmojiSet } from './types';

type Entry = [char: string, score: number];

const FREQUENT_KEY = 'emojiFrequent';
const TONE_KEY = 'emojiTone';
const LEGACY_FREQUENT_KEY = 'emoji-mart.frequently';
const LEGACY_KEYS = [LEGACY_FREQUENT_KEY, 'emoji-mart.last', 'emoji-mart.skin'];
const KEPT = 48;
const DECAY = 0.95;

function readJson(key: string): any {
    try {
        return JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
        return null;
    }
}

function write(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        console.error(e);
    }
}

function entries(): Entry[] {
    const stored = readJson(FREQUENT_KEY);
    return Array.isArray(stored) ? stored : [];
}

export function frequentChars(): string[] {
    return entries().map(([char]) => char);
}

export function recordUse(char: string): void {
    const rest = entries().filter(([other]) => other !== char).map(([other, score]): Entry => [other, score * DECAY]);
    const score = (entries().find(([other]) => other === char)?.[1] ?? 0) * DECAY + 1;
    write(FREQUENT_KEY, [[char, score] as Entry, ...rest].sort((a, b) => b[1] - a[1]).slice(0, KEPT));
}

export function readTone(): number {
    const tone = Number(readJson(TONE_KEY));
    return tone >= 1 && tone <= 5 ? tone : 0;
}

export function writeTone(tone: number): void {
    write(TONE_KEY, tone);
}

export function migrateLegacyUsage(set: EmojiSet): void {
    const frequent = readJson(LEGACY_FREQUENT_KEY);
    const skin = Number(readJson('emoji-mart.skin'));

    if (frequent && typeof frequent === 'object' && !entries().length) {
        const charOf = (id: string) => {
            const code = id.replaceAll('-', '_').replace(/^_/, '-').replace(/^male_/, 'man_').replace(/^female_/, 'woman_');
            return [`${code}_face`, code].flatMap((name) => set.items.find((item) => item.text.includes(`|${name}|`)) ?? [])[0]?.char;
        };
        write(FREQUENT_KEY, Object.entries(frequent)
            .flatMap(([id, count]): Entry[] => {
                const char = charOf(id);
                return char ? [[char, Number(count) || 0]] : [];
            })
            .sort((a, b) => b[1] - a[1])
            .slice(0, KEPT));
    }
    if (skin > 1 && skin <= 6 && !readTone()) {
        writeTone(skin - 1);
    }
    for (const key of LEGACY_KEYS) {
        localStorage.removeItem(key);
    }
}
