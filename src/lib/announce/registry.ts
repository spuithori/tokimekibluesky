import type { Component } from 'svelte';
import { loadCallLocale } from '$lib/calls/load';
import { sideState } from '$lib/classes/sideState.svelte';
import { ANNOUNCEMENT_IDS, type AnnouncementId } from './ids';

interface AnnouncementSpec {
    hero: () => Promise<Component>;
    action: () => void;
}

export interface Announcement extends AnnouncementSpec {
    id: AnnouncementId;
}

const SPECS: Record<AnnouncementId, AnnouncementSpec> = {
    calls: {
        hero: () => loadCallLocale().then(() => import('./items/CallsHero.svelte')).then((module) => module.default),
        action: () => {
            sideState.callOpen = true;
        },
    },
};

export const ANNOUNCEMENTS: Announcement[] = ANNOUNCEMENT_IDS.map((id) => ({ id, ...SPECS[id] }));
