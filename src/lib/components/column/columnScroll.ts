import { trimFeedAtBorder } from '$lib/components/timeline/feedTrim';
import { JUNK_SCROLL_SELECTOR } from '$lib/components/virtual/scroll-helpers';
import type { ColumnState } from '$lib/classes/columnState.svelte';
import { settingsStore } from '$lib/settings/settings.svelte';
import type { Column } from '$lib/types/column';

export function columnScrollElement(column: Column, isJunk: boolean): HTMLElement {
    if (settingsStore.design?.layout !== 'decks' || !column.scrollElement) {
        return document.documentElement;
    }
    return (isJunk && column.scrollElement.closest<HTMLElement>(JUNK_SCROLL_SELECTOR)) || column.scrollElement;
}

export function releaseOldPosts(column: Column, columnState: ColumnState, isJunk: boolean): void {
    if (column.data?.mergeSolo) {
        return;
    }
    const plan = trimFeedAtBorder(columnState.getFeed(column.id), column.style);
    if (plan && columnScrollElement(column, isJunk).scrollTop === 0) {
        columnState.updateFeed(column.id, feed => { feed.splice(plan.spliceStart); });
        column.data.cursor = plan.cursor;
    }
}
