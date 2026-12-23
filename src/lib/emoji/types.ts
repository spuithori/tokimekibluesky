import type { Component } from 'svelte';

export interface EmojiItem {
    id: string;
    char: string;
    code: string;
    label: string;
    src?: string;
    tone?: string;
    text: string;
}

export interface EmojiSection {
    id: string;
    label: string;
    icon: Component<any>;
    items: EmojiItem[];
    cell?: number;
}

export interface EmojiSet {
    groups: { label: string; items: EmojiItem[] }[];
    items: EmojiItem[];
    byChar: Map<string, EmojiItem>;
    tones: string[];
}
