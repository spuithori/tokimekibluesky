import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import VirtualListEffectFixture from '$lib/test-fixtures/VirtualListEffectFixture.svelte';
import { createSignal } from '$lib/test-fixtures/signal.svelte';

let app: Record<string, unknown> | undefined;

beforeAll(() => {
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
    return () => vi.unstubAllGlobals();
});

afterEach(async () => {
    if (app) await unmount(app);
    app = undefined;
    document.body.replaceChildren();
});

async function replaceItemsInsideEffect(next: string[]) {
    const signal = createSignal();
    const onerror = vi.fn();
    app = mount(VirtualListEffectFixture, { target: document.body, props: { next, signal, onerror } });
    flushSync();
    await tick();
    const rows = () => new Map([...document.querySelectorAll('.virtual-item p')].map((el) => [el.textContent, el]));
    const before = rows();
    expect(before.has('row-0')).toBe(true);
    signal.count++;
    flushSync();
    await tick();
    return { before, after: rows(), onerror };
}

describe('VirtualList items replaced inside an effect', () => {
    it('empties without rendering rows that no longer exist', async () => {
        const { after, onerror } = await replaceItemsInsideEffect([]);
        expect(onerror).not.toHaveBeenCalled();
        expect([...after.keys()]).toEqual([]);
    });

    it('shrinks without rendering rows that no longer exist', async () => {
        const { after, onerror } = await replaceItemsInsideEffect(['row-0', 'row-1']);
        expect(onerror).not.toHaveBeenCalled();
        expect([...after.keys()]).toEqual(['row-0', 'row-1']);
    });

    it('keeps surviving rows mounted when items are trimmed from the top', async () => {
        const survivors = Array.from({ length: 5 }, (_, i) => `row-${i + 5}`);
        const { before, after, onerror } = await replaceItemsInsideEffect(survivors);
        expect(onerror).not.toHaveBeenCalled();
        expect(survivors.every((id) => after.has(id) && after.get(id) === before.get(id))).toBe(true);
    });
});
