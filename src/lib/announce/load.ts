import { addLocales, getLocale } from 'tokimeki-i18n';
import { announceState } from './announceState.svelte';
import type { Announcement } from './registry';

const ja = () => import('./locales/ja.json');
const en = () => import('./locales/en.json');

let locale: Promise<void> | null = null;

function ensureLocale(): Promise<void> {
    const current = getLocale() ?? 'en';
    locale ??= addLocales({ ja: [ja], en: [en], ...(current === 'ja' || current === 'en' ? {} : { [current]: [en] }) }).catch((e) => {
        locale = null;
        throw e;
    });
    return locale;
}

export async function loadAnnouncement(item: Announcement) {
    try {
        const [{ default: Dialog }, Hero] = await Promise.all([import('./AnnounceDialog.svelte'), item.hero(), ensureLocale()]);
        return { Dialog, Hero };
    } catch (e) {
        console.warn('Announcement failed to load:', e);
        announceState.skip();
        throw e;
    }
}
