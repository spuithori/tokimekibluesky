import { tick } from 'svelte';
import { get } from 'svelte/store';
import { currentTimeline, settings } from '$lib/stores';

interface SlotLookup {
    slotIndexOf(id: string): number;
}

export async function revealColumn(columnState: SlotLookup, id: string): Promise<void> {
    if (get(settings).design.layout !== 'decks') {
        const slotIndex = columnState.slotIndexOf(id);
        if (slotIndex !== -1) {
            currentTimeline.set(slotIndex);
        }
        return;
    }
    await tick();
    requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-flip-id="${CSS.escape(id)}"]`);
        el?.scrollIntoView({ inline: 'center', behavior: 'smooth' });
    });
}
