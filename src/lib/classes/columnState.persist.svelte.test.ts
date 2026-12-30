import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ accountsDb: {} }));
vi.mock('$lib/classes/appState.svelte', () => ({ appState: { getFreshHandle: () => undefined } }));
vi.mock('$lib/classes/settingsState.svelte', () => ({ settingsState: { settings: { markedUnread: false } } }));

import { ColumnState } from './columnState.svelte';

it('saves columns on setting changes but not on badge or refresh-time changes', () => {
    let saves = 0;
    let state!: ColumnState;
    const destroy = $effect.root(() => {
        state = new ColumnState(true);
        state.add({ id: 'a', did: 'did:plc:a', algorithm: { type: 'default' }, style: 'default', settings: {}, unreadCount: 0, lastRefresh: '0', data: { feed: [], cursor: '' } });
        $effect(() => {
            void state.syncColumns;
            saves++;
        });
    });
    flushSync();
    const before = saves;

    state.columns[0].unreadCount = 3;
    state.columns[0].lastRefresh = '1';
    flushSync();
    expect(saves).toBe(before);

    state.columns[0].settings.autoRefresh = 30;
    flushSync();
    expect(saves).toBe(before + 1);
    destroy();
});
