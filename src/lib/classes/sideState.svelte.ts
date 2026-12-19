export type SideItem = 'feeds' | 'chat' | 'notifications' | 'search' | 'profile' | 'refresher' | 'scroll-top' | 'releaseJunk' | 'columns' | 'topic' | 'tokmek' | 'workspace' | 'viewer' | 'call';
const DEFAULT_ITEMS: SideItem[] = ['workspace', 'feeds', 'search', 'profile'];
const REMOVED_ITEMS = ['diary', 'atmosphere', 'bluecast'];
export const ALL_ITEMS: SideItem[] = ['workspace', 'feeds', 'chat', 'call', 'notifications', 'search', 'topic', 'profile', 'tokmek', 'refresher', 'scroll-top', 'columns', 'viewer'];

class SideState {
    items: SideItem[] = $state(DEFAULT_ITEMS);
    isTokStart = $state(false);
    callOpen = $state(false);

    constructor() {
        const storageItems = localStorage.getItem('sideItems') || JSON.stringify(DEFAULT_ITEMS);
        this.items = JSON.parse(storageItems);

        if (!Array.isArray(this.items)) {
            this.items = DEFAULT_ITEMS;
        }

        this.items = this.items.filter((item) => !REMOVED_ITEMS.includes(item));
    }

    pin(item: SideItem) {
        this.items.push(item);
    }

    unpin(item: SideItem) {
        this.items = this.items.filter(_item => _item !== item);
    }
}

export const sideState = new SideState();