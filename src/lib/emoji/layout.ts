import type { EmojiItem } from './types';

export const HEADER_HEIGHT = 32;

export interface Shelf {
    start: number;
    height: number;
    header: number;
    columns: number;
    pitch: number;
    rows: number;
    offset: number;
    items: EmojiItem[];
}

export function layoutShelves(sections: { items: EmojiItem[]; cell?: number; label?: string }[], width: number, cell = 40): Shelf[] {
    let start = 0;
    let offset = 0;

    return sections.map((section) => {
        const columns = Math.max(1, Math.floor(width / (section.cell ?? cell)));
        const pitch = width / columns;
        const rows = Math.ceil(section.items.length / columns);
        const header = section.label ? HEADER_HEIGHT : 0;
        const shelf = { start, height: header + rows * pitch, header, columns, pitch, rows, offset, items: section.items };
        start += shelf.height;
        offset += section.items.length;
        return shelf;
    });
}

export function visibleRows(shelf: Shelf, top: number, height: number, spare = 3): number[] {
    const above = top - shelf.start - shelf.header;
    const first = Math.max(0, Math.floor(above / shelf.pitch) - spare);
    const last = Math.min(shelf.rows, Math.ceil((above + height) / shelf.pitch) + spare);
    return Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i);
}

export function shelfAt(shelves: Shelf[], index: number): Shelf | undefined {
    return shelves.findLast((shelf) => shelf.items.length > 0 && shelf.offset <= index);
}

export function moveIndex(shelves: Shelf[], index: number, key: string): number {
    const filled = shelves.filter((shelf) => shelf.items.length);
    const total = filled.reduce((sum, shelf) => sum + shelf.items.length, 0);
    if (!total) return -1;
    if (index < 0) return 0;
    if (key === 'ArrowLeft') return Math.max(0, index - 1);
    if (key === 'ArrowRight') return Math.min(total - 1, index + 1);

    const at = filled.findLastIndex((shelf) => shelf.offset <= index);
    const shelf = filled[at];
    const local = index - shelf.offset;
    const column = local % shelf.columns;
    const row = Math.floor(local / shelf.columns);

    if (key === 'ArrowDown') {
        if (row < shelf.rows - 1) return shelf.offset + Math.min(local + shelf.columns, shelf.items.length - 1);
        const next = filled[at + 1];
        return next ? next.offset + Math.min(column, next.items.length - 1) : index;
    }
    if (row > 0) return index - shelf.columns;
    const previous = filled[at - 1];
    if (!previous) return -1;
    const lastRow = (previous.rows - 1) * previous.columns;
    return previous.offset + Math.min(lastRow + column, previous.items.length - 1);
}
