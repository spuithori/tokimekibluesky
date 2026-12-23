import type { EmojiItem } from './types';

const HIRAGANA = /[\u3041-\u3096]/g;

export function normalize(text: string): string {
    return text
        .normalize('NFKC')
        .toLowerCase()
        .replace(HIRAGANA, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60));
}

function rank(text: string, token: string): number {
    if (text.includes(`|${token}|`)) return 0;
    if (text.includes(`|${token}`)) return 1;
    if (text.includes(` ${token} `) || text.endsWith(` ${token}`)) return 2;
    if (text.includes(` ${token}`)) return 3;
    return text.includes(token) ? 4 : -1;
}

export function searchEmojis(items: EmojiItem[], query: string, limit = Infinity, frequent: string[] = []): EmojiItem[] {
    const text = normalize(query).replace(/^:|:$/g, '');
    const found = searchTokens(items, text.split(/\s+/), limit, frequent);
    return found.length || !text.includes('_') ? found : searchTokens(items, text.split(/[\s_]+/), limit, frequent);
}

function searchTokens(items: EmojiItem[], words: string[], limit: number, frequent: string[]): EmojiItem[] {
    const tokens = words.filter(Boolean);
    if (!tokens.length) return [];

    const buckets: EmojiItem[][] = [[], [], [], [], []];

    for (const item of items) {
        let worst = 0;
        for (const token of tokens) {
            const found = rank(item.text, token);
            if (found < 0) {
                worst = -1;
                break;
            }
            worst = Math.max(worst, found);
        }
        if (worst >= 0) buckets[worst].push(item);
    }

    if (frequent.length) {
        const order = (item: EmojiItem) => {
            const at = frequent.indexOf(item.char);
            return at < 0 ? frequent.length : at;
        };
        for (const bucket of buckets) bucket.sort((a, b) => order(a) - order(b));
    }

    return buckets.flat().slice(0, limit);
}
