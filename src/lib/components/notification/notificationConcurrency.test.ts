import { describe, it, expect } from 'vitest';
import { loadMoreNotificationColumn, refreshNotificationColumn, type NotificationCtx } from './notificationPipeline';
import { getNotificationLedger } from './notificationLedger';

let seq = 0;

function like(i: number) {
    const subject = `at://did:plc:me/app.bsky.feed.post/${i}`;
    return {
        uri: `at://did:plc:u${i}/app.bsky.feed.like/${i}`,
        author: { did: `did:plc:u${i}`, handle: `u${i}.test`, viewer: {} },
        reason: 'like',
        reasonSubject: subject,
        record: { subject: { uri: subject } },
        isRead: false,
        indexedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    };
}

function setup() {
    const id = `concurrency${++seq}`;
    let feed: any[] = [];
    const column: any = { id, algorithm: { type: 'notification' }, did: 'did:plc:me', settings: {}, data: { cursor: '' } };
    const pages: Record<string, any> = {};
    const gates = new Map<string, () => void>();
    const get = async (nsid: string, params: any) => {
        if (nsid.endsWith('listNotifications')) {
            return pages[params.cursor];
        }
        const uri = params.uris[0];
        if (uri.endsWith('/5')) {
            await new Promise<void>(resolve => gates.set('older', resolve));
        }
        return { posts: params.uris.map((u: string) => ({ uri: u })) };
    };
    const ctx: NotificationCtx = {
        column,
        columnState: {
            getFeed: () => feed,
            setFeed: (_, next) => { feed = next; },
            replaceFeed: (_, fn) => { feed = fn(feed); },
        },
        _agent: { xrpc: { get } },
    };
    return { ctx, id, pages, gates, getFeed: () => feed };
}

describe('overlapping notification fetches', () => {
    it('keeps arrivals that land while an older page is still resolving', async () => {
        const { ctx, id, pages, gates, getFeed } = setup();
        pages[''] = { cursor: 'c1', notifications: [like(10)] };
        await loadMoreNotificationColumn(ctx);

        pages.c1 = { cursor: 'c2', notifications: [like(5)] };
        const older = loadMoreNotificationColumn(ctx);
        await expect.poll(() => gates.has('older')).toBe(true);

        pages[''] = { cursor: 'c1', notifications: [like(11), like(10)] };
        await refreshNotificationColumn(ctx);
        gates.get('older')!();
        await older;

        const expected = [11, 10, 5].map(i => like(i).uri);
        expect(getNotificationLedger(id).notifications.map(n => n.uri).sort()).toEqual([...expected].sort());
        expect(getFeed().flatMap(g => g.notifications.map((n: any) => n.uri))).toEqual(expected);
    });
});
