import { describe, it, expect } from 'vitest';
import {
    getNotificationLedger,
    resetNotificationLedger,
    deleteNotificationLedger,
    moveNotificationLedger,
    clearAllNotificationLedgers,
    clearSourceUnreadCount,
    getSourceUnreadCount,
    hasUnreadChangedSince,
    nextRequestSeq,
    setSourceUnreadCount,
} from './notificationLedger';

let seq = 0;
const uid = () => `ledger-test-${++seq}`;

describe('notificationLedger', () => {
    it('creates a ledger on first access and returns the same instance afterwards', () => {
        const id = uid();
        const ledger = getNotificationLedger(id);
        expect(ledger.notifications).toEqual([]);
        expect(ledger.epoch).toBe(0);
        expect(ledger.fetchedReasons).toBeUndefined();
        expect(getNotificationLedger(id)).toBe(ledger);
    });

    it('reset clears content and bumps the epoch, but only for existing ledgers', () => {
        const id = uid();
        resetNotificationLedger(id);
        const ledger = getNotificationLedger(id);
        expect(ledger.epoch).toBe(0);

        ledger.notifications = [{ uri: 'x' } as any];
        ledger.fetchedReasons = ['like'];
        resetNotificationLedger(id);
        expect(ledger.notifications).toEqual([]);
        expect(ledger.fetchedReasons).toBeUndefined();
        expect(ledger.epoch).toBe(1);
    });

    it('delete bumps the epoch on the orphaned reference before removal', () => {
        const id = uid();
        const ledger = getNotificationLedger(id);
        const epoch = ledger.epoch;
        deleteNotificationLedger(id);
        expect(ledger.epoch).toBe(epoch + 1);
        expect(getNotificationLedger(id)).not.toBe(ledger);
    });

    it('move transfers the ledger to a new id', () => {
        const from = uid();
        const to = uid();
        const ledger = getNotificationLedger(from);
        ledger.fetchedReasons = ['like'];
        moveNotificationLedger(from, to);
        expect(getNotificationLedger(to)).toBe(ledger);
        expect(getNotificationLedger(from)).not.toBe(ledger);
    });

    it('clearAll bumps every epoch and empties the map', () => {
        const a = getNotificationLedger(uid());
        const b = getNotificationLedger(uid());
        const aEpoch = a.epoch;
        const bEpoch = b.epoch;
        clearAllNotificationLedgers();
        expect(a.epoch).toBe(aEpoch + 1);
        expect(b.epoch).toBe(bEpoch + 1);
    });

    it('seeds lastChimedAt with creation time and keeps it across reset', () => {
        const id = uid();
        const before = Date.now();
        const ledger = getNotificationLedger(id);
        expect(ledger.lastChimedAt).toBeGreaterThanOrEqual(before);
        expect(ledger.lastChimedAt).toBeLessThanOrEqual(Date.now());

        ledger.lastChimedAt = ledger.lastChimedAt + 60_000;
        const kept = ledger.lastChimedAt;
        resetNotificationLedger(id);
        expect(ledger.lastChimedAt).toBe(kept);
    });

    it('ignores counts requested before the latest applied one or before a clear', () => {
        const did = `did:plc:${uid()}`;
        const early = nextRequestSeq();
        const late = nextRequestSeq();
        expect(setSourceUnreadCount(did, 'bluesky', false, 4, late)).toBe(true);
        expect(setSourceUnreadCount(did, 'bluesky', false, 1, early)).toBe(false);
        expect(getSourceUnreadCount(did, 'bluesky', false)).toBe(4);

        const inFlight = nextRequestSeq();
        clearSourceUnreadCount(did, 'bluesky');
        expect(setSourceUnreadCount(did, 'bluesky', false, 4, inFlight)).toBe(false);
        expect(getSourceUnreadCount(did, 'bluesky', false)).toBe(0);
    });

    it('reports a change in either direction until a later fetch, but not for zero', () => {
        const did = `did:plc:${uid()}`;
        const changed = (seq: number) => hasUnreadChangedSince(did, 'bluesky', false, seq);
        setSourceUnreadCount(did, 'bluesky', false, 5);
        const fetched = nextRequestSeq();
        expect(changed(fetched)).toBe(false);
        setSourceUnreadCount(did, 'bluesky', false, 5);
        expect(changed(fetched)).toBe(false);
        setSourceUnreadCount(did, 'bluesky', false, 3);
        expect(changed(fetched)).toBe(true);
        setSourceUnreadCount(did, 'bluesky', false, 0);
        expect(changed(fetched)).toBe(false);
        setSourceUnreadCount(did, 'bluesky', false, 5);
        expect(changed(fetched)).toBe(true);
    });
});
