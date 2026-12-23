import { loadEmojis, withTone } from './data';
import { searchEmojis } from './search';
import { frequentChars, migrateLegacyUsage, readTone } from './usage';

const LIMIT = 8;

export interface EmojiSuggestion {
    char: string;
    emoji: string;
    name: string;
}

export async function suggestEmojis(locale: string | null | undefined, query: string): Promise<EmojiSuggestion[]> {
    const set = await loadEmojis(locale);
    migrateLegacyUsage(set);
    const frequent = frequentChars();
    const found = query
        ? searchEmojis(set.items, query, LIMIT, frequent)
        : [...new Set([...frequent.flatMap((char) => set.byChar.get(char) ?? []), ...set.items.slice(0, LIMIT)])].slice(0, LIMIT);
    const tone = readTone();

    return found.map((item) => ({ char: item.char, emoji: withTone(item, tone), name: item.code }));
}
