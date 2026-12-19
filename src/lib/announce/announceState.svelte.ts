import { settingsStore } from '$lib/settings/settings.svelte';
import { ANNOUNCEMENTS, type Announcement } from './registry';

class AnnounceState {
    #closed = $state(false);
    #skipped = $state(false);
    #forced = $state.raw<Announcement | undefined>(
        import.meta.env.DEV ? ANNOUNCEMENTS.find((item) => item.id === new URLSearchParams(location.search).get('announce')) : undefined,
    );

    get #pending(): Announcement | undefined {
        const seen = settingsStore.announcements.seen;
        return this.#forced ?? ANNOUNCEMENTS.find((item) => !seen.includes(item.id));
    }

    get current(): Announcement | undefined {
        return this.#closed || this.#skipped ? undefined : this.#pending;
    }

    get claimed(): boolean {
        return !this.#skipped && (this.#closed || this.#pending !== undefined);
    }

    skip(): void {
        this.#skipped = true;
    }

    dismiss(): void {
        const item = this.current;
        if (!item) {
            return;
        }
        this.#closed = true;
        if (this.#forced) {
            this.#forced = undefined;
            return;
        }
        settingsStore.announcements.seen.push(item.id);
    }
}

export const announceState = new AnnounceState();
