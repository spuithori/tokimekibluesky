import { beforeEach, describe, expect, it, vi } from 'vitest';

const { playSound } = vi.hoisted(() => ({ playSound: vi.fn() }));
vi.mock('$lib/sounds', () => ({ playSound, instantPlaySound: vi.fn() }));
vi.mock('$lib/homeplus/lifecycle', () => ({
    isHomePlusColumn: () => false,
    isHomePlusPending: () => false,
    prepareHomePlusColumn: vi.fn(),
    restoreHomePlusColumn: async () => false,
}));

import { refreshColumn } from './refreshColumn';

const ME = 'did:plc:me';
const post = (n: number, extra = {}) => ({ post: { uri: `at://p/${n}`, indexedAt: `t${n}` }, ...extra });
const message = (id: string, did = 'did:plc:friend') => ({ id, sentAt: `t-${id}`, sender: { did } });
const uris = (feed: any[]) => feed.map(item => item.post.uri.split('/').at(-1));

function setup(type: string, { feed = [] as any[], page = {} as any, auto = true, scrollTop = 0, column: over = {} } = {}) {
    vi.stubGlobal('document', { documentElement: { scrollTop, scrollHeight: 1000, clientHeight: 500 } });
    const feeds = new Map([['c', feed]]);
    const column: any = { id: 'c', did: ME, algorithm: { type, id: 'convo' }, style: 'default', settings: { playSound: 'bell' }, lastRefresh: 'before', data: { cursor: 'old', feed: [] }, ...over };
    const columnState: any = {
        columns: [column],
        getFeed: (id: string) => feeds.get(id) ?? [],
        clearFeed: (id: string) => feeds.set(id, []),
        replaceFeed: (id: string, fn: any) => feeds.set(id, fn(feeds.get(id))),
        updateFeed: (id: string, fn: any) => { const next = feeds.get(id)!.slice(); fn(next); feeds.set(id, next); },
        setFeedError: vi.fn(),
        clearFeedError: vi.fn(),
    };
    const agent = {
        did: () => ME,
        getTimeline: vi.fn(async () => page),
        getChatLogs: vi.fn(async () => {}),
        xrpc: { get: vi.fn(async () => page), post: vi.fn(async () => {}) },
    };
    let generation = 0;
    const remount = vi.fn(() => { generation++; });
    const run = () => refreshColumn({ column, columnState, deckColumns: () => [column], agent, isAutoRefresh: auto, isJunk: false, generation: () => generation, remount });
    return { run, column, columnState, agent, remount, feed: () => feeds.get('c')! };
}

beforeEach(() => { playSound.mockClear(); });

describe.each(['chat', 'chatList'])('%s with a conversation', (type) => {
    it('appends only new messages, oldest first', async () => {
        const t = setup(type, { feed: [message('1')], page: { cursor: 'next', messages: [message('3'), message('2'), message('1')] } });
        expect(await t.run()).toBe(true);
        expect(t.feed().map(m => m.id)).toEqual(['1', '2', '3']);
        expect(t.column.data.cursor).toBe('old');
        expect(t.column.lastRefresh).not.toBe('before');
        expect(t.agent.xrpc.post).not.toHaveBeenCalled();
    });

    it('takes the cursor on the first load and marks as read only on a manual refresh', async () => {
        const t = setup(type, { auto: false, page: { cursor: 'next', messages: [message('1')] } });
        await t.run();
        expect(t.column.data.cursor).toBe('next');
        expect(t.agent.xrpc.post).toHaveBeenCalledWith('chat.bsky.convo.updateRead', { convoId: 'convo' }, expect.anything());
        expect(t.agent.getChatLogs).toHaveBeenCalledOnce();
    });
});

it('chimes for a friend\'s message but not for my own', async () => {
    await setup('chat', { page: { messages: [message('1')] } }).run();
    expect(playSound).toHaveBeenCalledExactlyOnceWith('t-1', 'before', 'bell');
    playSound.mockClear();
    await setup('chat', { page: { messages: [message('1', ME)] } }).run();
    expect(playSound).not.toHaveBeenCalled();
});

it('reloads the conversation list without touching messages', async () => {
    const t = setup('chatList', { column: { algorithm: { type: 'chatList' } } });
    expect(await t.run()).toBe(true);
    expect(t.remount).toHaveBeenCalledOnce();
    expect(t.agent.xrpc.get).not.toHaveBeenCalled();
});

it('leaves a realtime column alone', async () => {
    const t = setup('realtime', { feed: [post(1)] });
    expect(await t.run()).toBe(false);
    expect(uris(t.feed())).toEqual(['1']);
    expect(t.remount).not.toHaveBeenCalled();
});

it.each([['bookmark', 0], ['thread', undefined], ['author', undefined]])('empties and reloads a %s column', async (type, cursor) => {
    const t = setup(type, { feed: [post(1)] });
    expect(await t.run()).toBe(true);
    expect(t.feed()).toEqual([]);
    expect(t.column.data.cursor).toBe(cursor);
    expect(t.remount).toHaveBeenCalledOnce();
});

it('replaces a video column with the latest page', async () => {
    const t = setup('default', { feed: [post(1)], page: { cursor: 'next', feed: [post(3), post(2)] }, column: { style: 'video' } });
    expect(await t.run()).toBe(true);
    expect(uris(t.feed())).toEqual(['3', '2']);
    expect(t.column.data.cursor).toBe('next');
    expect(t.remount).toHaveBeenCalledOnce();
});

describe('timeline', () => {
    it('puts new posts on top without duplicates, keeping reposts of a shown post', async () => {
        const t = setup('default', { feed: [post(1)], page: { cursor: 'next', feed: [post(2), post(1, { reason: { indexedAt: 'r' } }), post(1)] } });
        await t.run();
        expect(uris(t.feed())).toEqual(['2', '1', '1']);
        expect(t.feed().map(i => i.memoryCursor)).toEqual(['next', 'next', 'next']);
        expect(t.feed().some(i => i.isDivider)).toBe(false);
        expect(playSound).toHaveBeenCalledExactlyOnceWith('t2', 'before', 'bell');
    });

    it('marks the gap when nothing overlaps', async () => {
        const t = setup('default', { feed: [post(1)], page: { cursor: 'next', feed: [post(9), post(8)] } });
        await t.run();
        expect(t.feed().map(i => !!i.isDivider)).toEqual([false, true, false]);
    });

    it('drops a response that arrives after the column was reset', async () => {
        const t = setup('default', { feed: [post(1)], page: { cursor: 'next', feed: [post(2)] } });
        const running = t.run();
        t.remount();
        expect(await running).toBe(false);
        expect(uris(t.feed())).toEqual(['1']);
    });

    it.each([[[], 1], [[post(1)], 0]])('reports a failure only when nothing is shown', async (feed, errors) => {
        vi.spyOn(console, 'error').mockImplementationOnce(() => {});
        const t = setup('default', { feed });
        t.agent.getTimeline.mockRejectedValue(new Error('offline'));
        expect(await t.run()).toBe(false);
        expect(t.columnState.setFeedError).toHaveBeenCalledTimes(errors);
        expect(t.feed()).toEqual(feed);
    });

    it.each([[0, 40, 'c1'], [300, 60, 'old']])('trims old posts only at the top (scrollTop %i)', async (scrollTop, length, cursor) => {
        const feed = Array.from({ length: 60 }, (_, i) => post(i, { memoryCursor: `c${Math.floor(i / 20)}` }));
        const t = setup('default', { feed, scrollTop, page: { cursor: 'c0', feed: feed.slice(0, 20) } });
        await t.run();
        expect(t.feed()).toHaveLength(length);
        expect(t.column.data.cursor).toBe(cursor);
    });
});
