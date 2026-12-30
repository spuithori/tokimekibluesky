import type { NotificationView } from './notificationPipeline';

export type NotificationSource = 'bluesky' | 'mochott';

export interface NotificationLedger {
    notifications: NotificationView[];
    epoch: number;
    fetchedReasons?: string[];
    fetchedSeq: Partial<Record<NotificationSource, number>>;
    fetchedAt?: number;
    newestFetchedAt?: number;
    loadFailed: boolean;
    lastChimedAt: number;
}

interface UnreadState {
    count: number;
    appliedSeq: number;
    changedSeq: number;
}

const ledgers = new Map<string, NotificationLedger>();
const unreadStates = new Map<string, UnreadState>();
let requestSeq = 0;

export function nextRequestSeq(): number {
    requestSeq += 1;
    return requestSeq;
}

export function getNotificationLedger(columnId: string): NotificationLedger {
    let ledger = ledgers.get(columnId);
    if (!ledger) {
        ledger = { notifications: [], epoch: 0, fetchedReasons: undefined, fetchedSeq: {}, loadFailed: false, lastChimedAt: Date.now() };
        ledgers.set(columnId, ledger);
    }
    return ledger;
}

function unreadKey(did: string, source: NotificationSource, priority: boolean): string {
    return source === 'bluesky' ? `${did}\nbluesky\n${priority}` : `${did}\n${source}`;
}

export function getSourceUnreadCount(did: string, source: NotificationSource, priority: boolean): number {
    return unreadStates.get(unreadKey(did, source, priority))?.count ?? 0;
}

export function setSourceUnreadCount(did: string, source: NotificationSource, priority: boolean, count: number, seq: number = nextRequestSeq()): boolean {
    const key = unreadKey(did, source, priority);
    const prior = unreadStates.get(key);
    if (prior && prior.appliedSeq > seq) {
        return false;
    }
    unreadStates.set(key, {
        count,
        appliedSeq: seq,
        changedSeq: prior?.count === count ? prior.changedSeq : seq,
    });
    return true;
}

export function clearSourceUnreadCount(did: string, source: NotificationSource): void {
    const seq = nextRequestSeq();
    setSourceUnreadCount(did, source, false, 0, seq);
    if (source === 'bluesky') {
        setSourceUnreadCount(did, source, true, 0, seq);
    }
}

export function hasUnreadChangedSince(did: string, source: NotificationSource, priority: boolean, seq: number): boolean {
    const state = unreadStates.get(unreadKey(did, source, priority));
    return !!state && state.count > 0 && state.changedSeq > seq;
}

export function resetNotificationLedger(columnId: string): void {
    const ledger = ledgers.get(columnId);
    if (ledger) {
        ledger.notifications = [];
        ledger.fetchedReasons = undefined;
        ledger.fetchedSeq = {};
        ledger.fetchedAt = undefined;
        ledger.newestFetchedAt = undefined;
        ledger.loadFailed = false;
        ledger.epoch += 1;
    }
}

export function deleteNotificationLedger(columnId: string): void {
    const ledger = ledgers.get(columnId);
    if (ledger) {
        ledger.epoch += 1;
        ledgers.delete(columnId);
    }
}

export function moveNotificationLedger(fromId: string, toId: string): void {
    const ledger = ledgers.get(fromId);
    if (ledger) {
        ledgers.delete(fromId);
        ledgers.set(toId, ledger);
    }
}

export function clearAllNotificationLedgers(): void {
    for (const ledger of ledgers.values()) {
        ledger.epoch += 1;
    }
    ledgers.clear();
    unreadStates.clear();
}
