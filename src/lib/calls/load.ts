import { addLocales, getLocale } from 'tokimeki-i18n';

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

export const loadCallLocale = ensureLocale;
export const loadCallHost = () => ensureLocale().then(() => import('./CallHost.svelte'));
export const loadCallColumn = () => ensureLocale().then(() => import('./CallColumn.svelte'));
export const loadCallButton = () => ensureLocale().then(() => import('./CallButton.svelte'));
export const peersUseCalls = (dids: string[]) => import('./peer').then(({ allUseCalls }) => allUseCalls(dids));
export const loadCallStatus = () => ensureLocale().then(() => import('./ProfileCallStatus.svelte'));
