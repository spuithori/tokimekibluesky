import { describe, it, expect, vi } from 'vitest';
import { registerColumnRefresh } from '$lib/components/column/columnRefreshRegistry';
import { isPollDue, pollNotificationCounts } from './notificationPoll';
import { loadMoreNotificationColumn, refreshNotificationColumn, type NotificationCtx } from './notificationPipeline';

let seq = 0;

function setup(getPosts: () => Promise<any> = async () => ({ posts: [] })) {
    const id = `poll${++seq}`;
    const did = `did:plc:${id}`;
    const state = { count: 0, fail: false, notifications: [] as any[] };
    const list = vi.fn(async () => {
        if (state.fail) throw new Error('offline');
        return { cursor: 'next', notifications: state.notifications };
    });
    const agent = {
        getNotificationCount: vi.fn(async () => state.count),
        xrpc: { get: (nsid: string) => (nsid.endsWith('listNotifications') ? list() : getPosts()) },
    };
    const column: any = { id, did, algorithm: { type: 'notification' }, settings: {}, data: { cursor: '' } };
    let feed: any[] = [];
    const ctx: NotificationCtx = {
        column,
        columnState: { getFeed: () => feed, setFeed: (_, f) => { feed = f; }, replaceFeed: (_, fn) => { feed = fn(feed); } },
        _agent: agent,
    };
    let running: Promise<unknown> = Promise.resolve();
    const unsubscribe = registerColumnRefresh({
        column: () => column,
        refresh: () => { running = refreshNotificationColumn(ctx).catch(() => {}); },
    });
    const poll = async (count: number, columns = [column]) => {
        state.count = count;
        await pollNotificationCounts({ columns, agentFor: d => (d === did ? agent : undefined) });
        await running;
        return list.mock.calls.length;
    };
    return { ctx, state, list, column, poll, unsubscribe };
}

describe('notification polling', () => {
    it('leaves the first load to the timeline and fetches once per change', async () => {
        const { ctx, column, poll, unsubscribe } = setup();
        expect(await poll(2)).toBe(0);
        await loadMoreNotificationColumn(ctx);
        expect(await poll(2)).toBe(1);
        expect(await poll(3)).toBe(2);
        expect(column.unreadCount).toBe(3);
        expect(await poll(3)).toBe(2);
        expect(await poll(1)).toBe(3);
        expect(await poll(0)).toBe(3);
        unsubscribe();
    });

    it('retries a failed refresh on the next poll even when the count stays the same', async () => {
        const { ctx, state, poll, unsubscribe } = setup();
        await loadMoreNotificationColumn(ctx);
        state.fail = true;
        expect(await poll(1)).toBe(2);
        state.fail = false;
        expect(await poll(1)).toBe(3);
        expect(await poll(1)).toBe(3);
        unsubscribe();
    });

    it('recovers a column whose first load failed, including its paging cursor', async () => {
        const { ctx, state, column, poll, unsubscribe } = setup();
        state.fail = true;
        await expect(loadMoreNotificationColumn(ctx)).rejects.toThrow('offline');
        state.fail = false;
        expect(await poll(0)).toBe(2);
        expect(column.data.cursor).toBe('next');
        expect(await poll(0)).toBe(2);
        unsubscribe();
    });

    it('fetches again when the posts behind the notifications could not be loaded', async () => {
        const getPosts = vi.fn(async (): Promise<any> => { throw new Error('offline'); });
        const { ctx, state, poll, unsubscribe } = setup(getPosts);
        await loadMoreNotificationColumn(ctx);
        const subject = 'at://did:plc:me/app.bsky.feed.post/1';
        state.notifications = [{ uri: 'at://a/app.bsky.feed.like/1', author: { did: 'did:plc:a' }, reason: 'like', reasonSubject: subject, record: { subject: { uri: subject } }, isRead: false, indexedAt: new Date().toISOString() }];
        await poll(1);
        expect(ctx.columnState.getFeed('')[0].post).toBeUndefined();
        getPosts.mockResolvedValue({ posts: [{ uri: subject }] });
        await poll(1);
        expect(ctx.columnState.getFeed('')[0].post).toEqual({ uri: subject });
        unsubscribe();
    });

    it('polls an open side panel that is not part of the deck', async () => {
        const { ctx, poll, unsubscribe } = setup();
        await loadMoreNotificationColumn(ctx);
        expect(await poll(1, [])).toBe(2);
        unsubscribe();
    });
});

describe('isPollDue', () => {
    it('tolerates tick jitter and clock jumps', () => {
        expect(isPollDue(1_000_000, 1_029_000)).toBe(false);
        expect(isPollDue(1_000_000, 1_029_990)).toBe(true);
        expect(isPollDue(1_000_000, 900_000)).toBe(true);
    });
});
