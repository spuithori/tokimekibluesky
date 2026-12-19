import { flushSync } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

async function boot(stored?: unknown) {
    vi.resetModules();
    localStorage.clear();
    if (stored !== undefined) {
        localStorage.setItem('settings', JSON.stringify(stored));
    }
    return reboot();
}

async function reboot() {
    vi.resetModules();
    const { settingsStore } = await import('$lib/settings/settings.svelte');
    const { announceState } = await import('./announceState.svelte');
    return { settingsStore, announceState };
}

describe('announceState', () => {
    it('shows the calls announcement to a user who was here before it existed', async () => {
        const { announceState } = await boot({ version: 10 });
        expect(announceState.current?.id).toBe('calls');
        expect(announceState.claimed).toBe(true);
    });

    it('shows nothing to a brand-new user', async () => {
        const { announceState } = await boot();
        expect(announceState.current).toBeUndefined();
        expect(announceState.claimed).toBe(false);
    });

    it('keeps the slot for the rest of the boot after closing, and never returns on later boots', async () => {
        const { announceState, settingsStore } = await boot({ version: 10 });
        announceState.dismiss();
        flushSync();
        expect(announceState.current).toBeUndefined();
        expect(announceState.claimed).toBe(true);
        expect(settingsStore.announcements.seen).toEqual(['calls']);

        const next = await reboot();
        expect(next.announceState.current).toBeUndefined();
        expect(next.announceState.claimed).toBe(false);
    });

    it('stands down without recording when the announcement cannot be loaded, and tries again next boot', async () => {
        const { announceState, settingsStore } = await boot({ version: 10 });
        announceState.skip();
        flushSync();
        expect(announceState.current).toBeUndefined();
        expect(announceState.claimed).toBe(false);
        expect(settingsStore.announcements.seen).toEqual([]);

        const next = await reboot();
        expect(next.announceState.current?.id).toBe('calls');
    });
});
