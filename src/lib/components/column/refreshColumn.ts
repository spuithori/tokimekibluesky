import { tick } from 'svelte';
import type { ColumnState } from '$lib/classes/columnState.svelte';
import { CHAT_PROXY } from '$lib/components/chat/chatConst';
import { columnScrollElement, releaseOldPosts } from '$lib/components/column/columnScroll';
import { resetColumnForRefresh } from '$lib/components/column/forceRefresh';
import {
    claimNotificationChime,
    markNotificationsSeen,
    refreshNotificationColumn,
    syncNotificationBadges,
} from '$lib/components/notification/notificationPipeline';
import { toFeedLoadError } from '$lib/components/timeline/feedLoadError';
import { isVirtualTimelineEnabled } from '$lib/components/timeline/virtualGate';
import { isHomePlusColumn, isHomePlusPending, prepareHomePlusColumn, restoreHomePlusColumn } from '$lib/homeplus/lifecycle';
import { instantPlaySound, playSound } from '$lib/sounds';
import type { Column } from '$lib/types/column';

const NOTIFICATION_AUTO_REFRESH_TIMEOUT_MS = 20_000;
const CHAT_OPTIONS = { headers: { 'atproto-proxy': CHAT_PROXY } };

export interface ColumnRefreshContext {
    column: Column;
    columnState: ColumnState;
    deckColumns: () => Column[];
    agent: any;
    isAutoRefresh: boolean;
    isJunk: boolean;
    generation: () => unknown;
    remount: () => void;
}

type Refresher = (ctx: ColumnRefreshContext) => boolean | Promise<boolean>;

function postKey(item: any): string {
    const uri = item?.post?.uri;
    if (!uri) {
        return '';
    }
    return item.reason?.indexedAt ? `${uri}|${item.reason.indexedAt}` : uri;
}

function reload(cursor?: Column['data']['cursor']): Refresher {
    return ({ column, columnState, remount }) => {
        columnState.clearFeed(column.id);
        column.data.cursor = cursor;
        remount();
        return true;
    };
}

function resetAndReload({ column, columnState, remount }: ColumnRefreshContext): boolean {
    resetColumnForRefresh(column, columnState);
    remount();
    return true;
}

async function fetchLatestPosts(ctx: ColumnRefreshContext): Promise<any> {
    const { agent, column, columnState } = ctx;
    if (isHomePlusPending(column)) {
        await prepareHomePlusColumn(agent, column, () => columnState.columns);
    }
    const request = () => agent.getTimeline({ limit: 20, cursor: '', algorithm: column.algorithm });
    try {
        return await request();
    } catch (e) {
        if (!(await restoreHomePlusColumn(agent, column, e))) {
            throw e;
        }
        return await request();
    }
}

async function refreshTimeline(ctx: ColumnRefreshContext): Promise<boolean> {
    const { column, columnState, isJunk, generation } = ctx;
    const startedGeneration = generation();

    let res: any;
    try {
        res = await fetchLatestPosts(ctx);
    } catch (e) {
        console.error(e);
        if (!columnState.getFeed(column.id).length) {
            columnState.setFeedError(column.id, toFeedLoadError(column.algorithm.type, e));
        }
        return false;
    }

    if (generation() !== startedGeneration) {
        return false;
    }

    columnState.clearFeedError(column.id);

    const feed = columnState.getFeed(column.id);
    const pending = new Map<string, any>(res.feed.map((item: any) => [postKey(item), item]));
    const existingKeys = new Set<string>();
    for (const item of feed) {
        const key = postKey(item);
        if (pending.has(key)) {
            existingKeys.add(key);
            item.memoryCursor = res.cursor;
        }
    }
    const arrivals = res.feed
        .filter((item: any) => !existingKeys.has(postKey(item)))
        .map((item: any) => ({ ...item, memoryCursor: res.cursor }));

    if (!feed.length) {
        column.data.cursor = res.cursor;
    } else if (arrivals.length && arrivals.length === res.feed.length) {
        arrivals[arrivals.length - 1].isDivider = true;
    }

    if (arrivals.length) {
        const keepsPosition = feed.length > 0 && !column.settings?.refreshToTop && !isVirtualTimelineEnabled(column);
        const scrollEl = keepsPosition ? columnScrollElement(column, isJunk) : undefined;
        const distanceFromBottom = scrollEl ? scrollEl.scrollHeight - scrollEl.scrollTop : 0;

        columnState.replaceFeed(column.id, current => [...arrivals, ...current]);

        if (scrollEl && distanceFromBottom > scrollEl.clientHeight) {
            await tick();
            scrollEl.scrollTop = scrollEl.scrollHeight - distanceFromBottom;
        }
    }

    if (column.settings?.playSound) {
        playSound(columnState.getFeed(column.id)[0]?.post?.indexedAt, column.lastRefresh, column.settings.playSound);
    }
    releaseOldPosts(column, columnState, isJunk);
    column.lastRefresh = new Date().toISOString();
    return true;
}

async function refreshMessages(ctx: ColumnRefreshContext): Promise<boolean> {
    const { agent, column, columnState, isAutoRefresh, isJunk } = ctx;
    const convoId = (column.algorithm as { id?: string }).id;

    const res = await agent.xrpc.get('chat.bsky.convo.getMessages', { cursor: '', limit: 50, convoId }, CHAT_OPTIONS);
    if (!res) {
        return false;
    }

    const feed = columnState.getFeed(column.id);
    const existingIds = new Set(feed.map(message => message.id));
    const arrivals = res.messages.filter((message: any) => !existingIds.has(message.id)).reverse();

    if (!feed.length) {
        column.data.cursor = res.cursor;
    }
    if (arrivals.length) {
        columnState.replaceFeed(column.id, current => [...current, ...arrivals]);
    }

    if (!isAutoRefresh) {
        await agent.xrpc.post('chat.bsky.convo.updateRead', { convoId }, CHAT_OPTIONS);
        await agent.getChatLogs();
    }

    const latest = columnState.getFeed(column.id).at(-1);
    if (column.settings?.playSound && column.algorithm.type === 'chat' && latest?.sender?.did !== agent.did()) {
        playSound(latest?.sentAt, column.lastRefresh, column.settings.playSound);
    }
    releaseOldPosts(column, columnState, isJunk);
    column.lastRefresh = new Date().toISOString();
    return true;
}

function refreshChatList(ctx: ColumnRefreshContext): boolean | Promise<boolean> {
    if ((ctx.column.algorithm as { id?: string }).id) {
        return refreshMessages(ctx);
    }
    ctx.remount();
    return true;
}

async function refreshNotifications(ctx: ColumnRefreshContext): Promise<boolean> {
    const { agent, column, columnState, isAutoRefresh, isJunk, remount } = ctx;
    const scrollEl = isAutoRefresh ? undefined : columnScrollElement(column, isJunk);
    const isAtTop = scrollEl?.scrollTop === 0;

    const { newestIndexedAt, pruned } = await refreshNotificationColumn(
        { column, columnState, _agent: agent },
        {
            markAsRead: !isAutoRefresh,
            allowPrune: isAtTop,
            signal: isAutoRefresh ? AbortSignal.timeout(NOTIFICATION_AUTO_REFRESH_TIMEOUT_MS) : undefined,
        },
    );

    if (pruned || (column.settings?.onlyShowUnread && !isAutoRefresh)) {
        remount();
    }
    if (isAtTop) {
        scrollEl?.scrollTo(0, 0);
    }
    if (!isAutoRefresh) {
        await markShownNotificationsSeen(ctx);
    }
    if (claimNotificationChime(column.id, newestIndexedAt) && column.settings?.playSound) {
        instantPlaySound(column.settings.playSound);
    }
    return true;
}

export async function markShownNotificationsSeen({ agent, column, columnState, deckColumns }: ColumnRefreshContext): Promise<void> {
    await markNotificationsSeen({ column, columnState, _agent: agent });
    syncNotificationBadges(deckColumns(), column.did);
}

const refreshers: Partial<Record<Column['algorithm']['type'], Refresher>> = {
    default: refreshTimeline,
    custom: refreshTimeline,
    officialList: refreshTimeline,
    merge: refreshTimeline,
    cloudList: refreshTimeline,
    myPost: refreshTimeline,
    myMedia: refreshTimeline,
    notification: refreshNotifications,
    chat: refreshMessages,
    chatList: refreshChatList,
    thread: resetAndReload,
    bookmark: reload(0),
    realtime: () => false,
};
const reloadFromStart = reload();

export function refreshColumn(ctx: ColumnRefreshContext): boolean | Promise<boolean> {
    const { column, isAutoRefresh, isJunk } = ctx;

    if (isHomePlusColumn(column) && (column.algorithm.homePlus?.recipe?.sort ?? 'new') !== 'new') {
        return isAutoRefresh && columnScrollElement(column, isJunk).scrollTop > 0 ? false : resetAndReload(ctx);
    }
    if (column.style === 'video') {
        reloadFromStart(ctx);
    }
    return (refreshers[column.algorithm.type] ?? reloadFromStart)(ctx);
}
