import type { Column } from '$lib/types/column';
import {
    clearSourceUnreadCount,
    getNotificationLedger,
    getSourceUnreadCount,
    hasUnreadChangedSince,
    nextRequestSeq,
    resetNotificationLedger,
    type NotificationLedger,
    type NotificationSource,
} from './notificationLedger';
import {
    isMochottNotification,
    listMochottNotifications,
    mochottTypesFor,
    projectMochottNotification,
    updateMochottSeen,
} from './mochottNotifications';

export type NotificationFilter =
    | 'reply'
    | 'mention'
    | 'quote'
    | 'like'
    | 'repost'
    | 'follow'
    | 'like-via-repost'
    | 'repost-via-repost'
    | 'subscribed-post';

export interface NotificationAuthor {
    did: string;
    handle: string;
    displayName?: string;
    avatar?: string;
    description?: string;
    viewer: {
        muted?: boolean;
        following?: string;
        followedBy?: string;
    };
    verification?: {
        trustedVerifierStatus?: string;
        verifiedStatus?: string;
    };
    status?: {
        isActive?: boolean;
    };
}

export interface NotificationView {
    uri: string;
    author: NotificationAuthor;
    reason: string;
    reasonSubject?: string;
    record?: { subject?: { uri?: string } };
    isRead: boolean;
    indexedAt: string;
    mochott?: MochottDetail;
}

export interface MochottDetail {
    type: string;
    documentTitle?: string;
    url?: string;
    commentText?: string;
}

export interface NotificationPostView {
    uri: string;
    [k: string]: unknown;
}

export interface NotificationGroup {
    reason: string;
    notifications: NotificationView[];
    latestIndexedAt: string;
    key: string;
    subject?: string;
    post?: NotificationPostView;
}

export interface NotificationFeedStore {
    getFeed(columnId: string): any[];
    setFeed(columnId: string, feed: any[]): void;
    replaceFeed(columnId: string, fn: (feed: any[]) => any[]): void;
}

export interface NotificationCtx {
    column: Column;
    columnState: NotificationFeedStore;
    _agent: any;
}

export interface NotificationRefreshResult {
    newestIndexedAt?: string;
    pruned: boolean;
}

interface NotificationSnapshot {
    notifications: NotificationView[];
    groups: NotificationGroup[];
}

export const NOTIFICATION_DEFAULT_FILTERS: NotificationFilter[] = ['like', 'repost', 'reply', 'mention', 'quote', 'follow', 'subscribed-post'];
export const NOTIFICATION_FILTER_OPTIONS: NotificationFilter[] = ['like', 'repost', 'reply', 'mention', 'quote', 'follow', 'subscribed-post'];
export const NOTIFICATION_FETCH_LIMIT = 25;
export const NOTIFICATION_GAP_LIMIT = 100;
export const NOTIFICATION_GAP_MAX_REQUESTS = 2;
export const MAX_NOTIFICATIONS = 300;
export const GET_POSTS_CHUNK_SIZE = 25;

export type NotificationSourceMode = 'bluesky' | 'mochott' | 'all';

export function notificationSourceMode(column: Pick<Column, 'algorithm'>): NotificationSourceMode {
    const algorithm = column.algorithm?.algorithm;
    return algorithm === 'mochott' || algorithm === 'all' ? algorithm : 'bluesky';
}

export function notificationSources(column: Pick<Column, 'algorithm'>): NotificationSource[] {
    const mode = notificationSourceMode(column);
    return mode === 'all' ? ['bluesky', 'mochott'] : [mode];
}

export function ensureNotificationFilter(column: Column): string[] {
    if (!Array.isArray(column.filter) || !column.filter.length) {
        column.filter = [...NOTIFICATION_DEFAULT_FILTERS];
    }
    return column.filter;
}

export function resetNotificationColumnData(column: Column): void {
    column.data.cursor = '';
    resetNotificationLedger(column.id);
}

export function claimNotificationChime(columnId: string, newestIndexedAt: string | undefined): boolean {
    if (!newestIndexedAt) {
        return false;
    }
    const ledger = getNotificationLedger(columnId);
    const time = new Date(newestIndexedAt).getTime();
    if (!Number.isFinite(time) || time <= ledger.lastChimedAt) {
        return false;
    }
    ledger.lastChimedAt = time;
    return true;
}

function columnUnreadCount(column: Column): number {
    const priority = column.settings?.notificationPriority === true;
    let count = 0;
    for (const source of notificationSources(column)) {
        count += getSourceUnreadCount(column.did, source, priority);
    }
    return count;
}

export function syncNotificationBadges(columns: Column[], did: string): void {
    for (const column of columns) {
        if (column?.algorithm?.type === 'notification' && column.did === did) {
            column.unreadCount = columnUnreadCount(column);
        }
    }
}

export function isNotificationColumnStale(column: Column): boolean {
    const ledger = getNotificationLedger(column.id);
    if (!ledger.fetchedReasons) {
        return ledger.loadFailed;
    }
    const priority = column.settings?.notificationPriority === true;
    return notificationSources(column).some(source =>
        hasUnreadChangedSince(column.did, source, priority, ledger.fetchedSeq[source] ?? 0));
}

export function needsRefetchForFilter(column: Column): boolean {
    const fetched = getNotificationLedger(column.id).fetchedReasons;
    if (!Array.isArray(fetched)) {
        return true;
    }
    const filter = Array.isArray(column.filter) ? column.filter : [];
    return filter.some(reason => !fetched.includes(reason));
}

export function projectNotification(raw: any): NotificationView {
    const author = raw?.author ?? {};
    const viewer = author.viewer ?? {};
    const subjectUri = raw?.record?.subject?.uri;

    return {
        uri: raw.uri,
        author: {
            did: author.did,
            handle: author.handle,
            displayName: author.displayName,
            avatar: author.avatar,
            description: author.description,
            viewer: {
                muted: viewer.muted,
                following: viewer.following,
                followedBy: viewer.followedBy,
            },
            ...(author.verification ? {
                verification: {
                    trustedVerifierStatus: author.verification.trustedVerifierStatus,
                    verifiedStatus: author.verification.verifiedStatus,
                },
            } : {}),
            ...(author.status ? { status: { isActive: author.status.isActive } } : {}),
        },
        reason: raw.reason,
        ...(raw.reasonSubject !== undefined ? { reasonSubject: raw.reasonSubject } : {}),
        ...(subjectUri !== undefined ? { record: { subject: { uri: subjectUri } } } : {}),
        isRead: raw.isRead === true,
        indexedAt: raw.indexedAt,
    };
}

export function filterNotifications(
    items: NotificationView[],
    filter: string[],
    opts: { onlyUnread?: boolean; followingOnly?: boolean } = {},
): NotificationView[] {
    return items.filter(item =>
        filter.includes(item.reason)
        && !item?.author?.viewer?.muted
        && (!opts.onlyUnread || !item.isRead)
        && (!opts.followingOnly || !!item?.author?.viewer?.following || isMochottNotification(item)));
}

export function sameNotification(a: NotificationView, b: NotificationView): boolean {
    if (a === b) {
        return true;
    }
    if (a.uri !== b.uri
        || a.reason !== b.reason
        || a.reasonSubject !== b.reasonSubject
        || a.indexedAt !== b.indexedAt
        || a.isRead !== b.isRead
        || a.record?.subject?.uri !== b.record?.subject?.uri
        || a.mochott?.type !== b.mochott?.type
        || a.mochott?.documentTitle !== b.mochott?.documentTitle
        || a.mochott?.url !== b.mochott?.url
        || a.mochott?.commentText !== b.mochott?.commentText) {
        return false;
    }
    const aa = a.author;
    const ba = b.author;
    return aa.did === ba.did
        && aa.handle === ba.handle
        && aa.displayName === ba.displayName
        && aa.avatar === ba.avatar
        && aa.description === ba.description
        && aa.viewer?.muted === ba.viewer?.muted
        && aa.viewer?.following === ba.viewer?.following
        && aa.viewer?.followedBy === ba.viewer?.followedBy
        && aa.verification?.trustedVerifierStatus === ba.verification?.trustedVerifierStatus
        && aa.verification?.verifiedStatus === ba.verification?.verifiedStatus
        && aa.status?.isActive === ba.status?.isActive;
}

export function mergeNotifications(
    fresh: NotificationView[],
    existing: NotificationView[],
    opts: { markKnownAsRead?: boolean } = {},
): NotificationView[] {
    const markKnownAsRead = opts.markKnownAsRead ?? false;
    const existingByUri = new Map(existing.map(item => [item.uri, item]));
    const seen = new Set<string>();
    const merged: NotificationView[] = [];

    for (const item of fresh) {
        if (seen.has(item.uri)) continue;
        seen.add(item.uri);
        const prior = existingByUri.get(item.uri);
        const isRead = item.isRead || prior?.isRead === true || (markKnownAsRead && prior !== undefined);
        const resolved = isRead === item.isRead ? item : { ...item, isRead };
        merged.push(prior && sameNotification(prior, resolved) ? prior : resolved);
    }

    for (const item of existing) {
        if (seen.has(item.uri)) continue;
        seen.add(item.uri);
        const isRead = item.isRead || markKnownAsRead;
        merged.push(isRead === item.isRead ? item : { ...item, isRead });
    }

    return merged;
}

function groupKeyOf(item: NotificationView): string | null {
    const reasonSubject = item.reasonSubject || null;
    if (reasonSubject === null || item.reason === 'reply' || item.reason === 'mention' || item.reason === 'quote') {
        return null;
    }
    return `${reasonSubject}:${item.reason}`;
}

function makeGroup(members: NotificationView[]): NotificationGroup {
    const first = members[0];
    const groupKey = groupKeyOf(first);
    const key = groupKey === null ? `solo:${first.uri}` : `${groupKey}:${first.uri}`;
    const subject = first.mochott
        ? undefined
        : first.reasonSubject && first.reason !== 'reply' && first.reason !== 'quote'
            ? first.record?.subject?.uri
            : (first.uri && !first.uri.includes('app.bsky.graph.follow')
                ? first.uri
                : undefined);

    return {
        reason: first.reason,
        notifications: members,
        latestIndexedAt: first.indexedAt,
        key,
        subject,
    };
}

export function bundleNotifications(items: NotificationView[]): NotificationGroup[] {
    const buckets = new Map<string, NotificationView[]>();

    for (const item of items) {
        const bucketKey = groupKeyOf(item) ?? `solo:${item.uri}`;
        const bucket = buckets.get(bucketKey);
        if (bucket) {
            bucket.push(item);
        } else {
            buckets.set(bucketKey, [item]);
        }
    }

    const bundled: NotificationGroup[] = [];
    for (const bucket of buckets.values()) {
        const sorted = [...bucket].sort((a, b) => new Date(b.indexedAt).getTime() - new Date(a.indexedAt).getTime());
        bundled.push(makeGroup(sorted));
    }

    return bundled.sort((a, b) => new Date(b.latestIndexedAt).getTime() - new Date(a.latestIndexedAt).getTime());
}

export function applyLedgerToFeed(prevFeed: NotificationGroup[], notifications: NotificationView[]): NotificationGroup[] {
    const byUri = new Map(notifications.map(item => [item.uri, item]));
    const consumed = new Set<string>();
    const result: NotificationGroup[] = [];

    for (const group of prevFeed) {
        const members: NotificationView[] = [];
        let unchanged = true;
        for (const old of group.notifications) {
            const current = byUri.get(old.uri);
            if (!current) {
                unchanged = false;
                continue;
            }
            if (current !== old) {
                unchanged = false;
            }
            members.push(current);
            consumed.add(current.uri);
        }
        if (!members.length) {
            continue;
        }
        result.push(unchanged
            ? group
            : { ...group, notifications: members, latestIndexedAt: members[0].indexedAt });
    }

    let boundaryTime = -Infinity;
    for (const group of result) {
        const time = new Date(group.latestIndexedAt).getTime();
        if (time > boundaryTime) {
            boundaryTime = time;
        }
    }

    const newArrivals: NotificationView[] = [];
    const olderArrivals: NotificationView[] = [];
    for (const item of notifications) {
        if (consumed.has(item.uri)) {
            continue;
        }
        if (new Date(item.indexedAt).getTime() > boundaryTime) {
            newArrivals.push(item);
        } else {
            olderArrivals.push(item);
        }
    }

    if (newArrivals.length) {
        newArrivals.sort((a, b) => new Date(b.indexedAt).getTime() - new Date(a.indexedAt).getTime());

        const arrivalsByKey = new Map<string, NotificationView[]>();
        for (const item of newArrivals) {
            const groupKey = groupKeyOf(item);
            if (groupKey === null) {
                result.push(makeGroup([item]));
                continue;
            }
            const bucket = arrivalsByKey.get(groupKey);
            if (bucket) {
                bucket.push(item);
            } else {
                arrivalsByKey.set(groupKey, [item]);
            }
        }

        for (const [groupKey, items] of arrivalsByKey) {
            let targetIndex = -1;
            let targetTime = -Infinity;
            for (let i = 0; i < result.length; i++) {
                if (groupKeyOf(result[i].notifications[0]) !== groupKey) {
                    continue;
                }
                const time = new Date(result[i].latestIndexedAt).getTime();
                if (time > targetTime) {
                    targetTime = time;
                    targetIndex = i;
                }
            }
            if (targetIndex >= 0) {
                const target = result[targetIndex];
                const members = [...items, ...target.notifications];
                result[targetIndex] = {
                    ...target,
                    notifications: members,
                    latestIndexedAt: members[0].indexedAt,
                };
            } else {
                result.push(makeGroup(items));
            }
        }
    }

    if (olderArrivals.length) {
        result.push(...bundleNotifications(olderArrivals));
    }

    return result.sort((a, b) => new Date(b.latestIndexedAt).getTime() - new Date(a.latestIndexedAt).getTime());
}

function collectPosts(target: Map<string, NotificationPostView>, groups: NotificationGroup[]): void {
    for (const group of groups) {
        if (group?.post?.uri) {
            target.set(group.post.uri, group.post);
        }
    }
}

function attachPosts(groups: NotificationGroup[], posts: Map<string, NotificationPostView>): void {
    for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        const post = !group.post && group.subject ? posts.get(group.subject) : undefined;
        if (post) {
            groups[i] = { ...group, post };
        }
    }
}

export async function resolveSubjectPosts(ctx: NotificationCtx, groups: NotificationGroup[], signal?: AbortSignal): Promise<boolean> {
    const { column, columnState, _agent } = ctx;

    const knownPosts = new Map<string, NotificationPostView>();
    collectPosts(knownPosts, columnState.getFeed(column.id));
    collectPosts(knownPosts, groups);

    const unresolved = [...new Set(
        groups
            .filter(group => group.subject && !knownPosts.has(group.subject))
            .map(group => group.subject as string)
    )];

    const requests: Promise<boolean>[] = [];
    for (let i = 0; i < unresolved.length; i += GET_POSTS_CHUNK_SIZE) {
        const uris = unresolved.slice(i, i + GET_POSTS_CHUNK_SIZE);
        requests.push((async () => {
            try {
                const res = await _agent.xrpc.get('app.bsky.feed.getPosts', { uris }, { signal });
                for (const post of res.posts) {
                    knownPosts.set(post.uri, post);
                }
                return true;
            } catch (e) {
                console.error(e);
                return false;
            }
        })());
    }

    const results = requests.length ? await Promise.all(requests) : [];
    attachPosts(groups, knownPosts);
    return results.every(Boolean);
}

async function commitNotifications(
    ctx: NotificationCtx,
    ledger: NotificationLedger,
    epoch: number,
    build: (existing: NotificationView[], feed: NotificationGroup[]) => NotificationSnapshot,
    signal?: AbortSignal,
): Promise<{ notifications: NotificationView[]; resolved: boolean } | null> {
    const { column, columnState } = ctx;
    const baseNotifications = ledger.notifications;
    const baseFeed = columnState.getFeed(column.id);

    let next = build(baseNotifications, baseFeed);
    const resolved = await resolveSubjectPosts(ctx, next.groups, signal);

    if (ledger.epoch !== epoch) {
        return null;
    }

    const feed = columnState.getFeed(column.id);
    if (ledger.notifications !== baseNotifications || feed !== baseFeed) {
        const posts = new Map<string, NotificationPostView>();
        collectPosts(posts, next.groups);
        collectPosts(posts, feed);
        next = build(ledger.notifications, feed);
        attachPosts(next.groups, posts);
    }

    ledger.notifications = next.notifications;
    if (feed.length !== next.groups.length || !feed.length || next.groups.some((group, i) => group !== feed[i])) {
        columnState.setFeed(column.id, next.groups);
    }

    return { notifications: next.notifications, resolved };
}

export async function refreshNotificationColumn(
    ctx: NotificationCtx,
    opts: { markAsRead?: boolean; allowPrune?: boolean; signal?: AbortSignal } = {},
): Promise<NotificationRefreshResult> {
    const { column, columnState } = ctx;
    const markAsRead = opts.markAsRead ?? false;
    const isBlueskyOnly = notificationSourceMode(column) === 'bluesky';

    const filter = ensureNotificationFilter(column);
    const ledger = getNotificationLedger(column.id);
    const epoch = ledger.epoch;
    const seq = nextRequestSeq();
    const startedAt = Date.now();
    const willPrune = !!opts.allowPrune && ledger.notifications.length >= MAX_NOTIFICATIONS;

    const pages = await fetchSourcePages(ctx, notificationSources(column), filter, null, true, {
        since: willPrune ? undefined : ledger.newestFetchedAt,
        signal: opts.signal,
    });

    if (ledger.epoch !== epoch) {
        return { newestIndexedAt: undefined, pruned: false };
    }

    const onlyUnread = column.settings?.onlyShowUnread === true;
    const filterOpts = { onlyUnread, followingOnly: column.settings?.notificationPriority === true };
    const received = pages.flatMap(page => page.items);
    let fresh = filterNotifications(received, filter, filterOpts);
    if (!isBlueskyOnly) {
        fresh.sort(byNewest);
    }
    if (onlyUnread && markAsRead) {
        const shownUris = new Set(
            columnState.getFeed(column.id).flatMap(group => group?.notifications?.map((item: NotificationView) => item.uri) ?? [])
        );
        fresh = fresh.filter(item => !shownUris.has(item.uri));
    }
    const readUris = onlyUnread ? new Set(received.filter(item => item.isRead).map(item => item.uri)) : undefined;

    const recovered = ledger.loadFailed && !ledger.fetchedReasons;
    let pruned = false;
    let cursors: SourceCursors | null = null;

    const committed = await commitNotifications(ctx, ledger, epoch, (existing, feed) => {
        pruned = false;
        let notifications: NotificationView[];

        if (onlyUnread) {
            notifications = mergeNotifications(fresh, markAsRead ? [] : existing.filter(item => !readUris!.has(item.uri)));
        } else {
            notifications = mergeNotifications(fresh, existing, { markKnownAsRead: markAsRead });
            if (opts.allowPrune && notifications.length > MAX_NOTIFICATIONS) {
                notifications = mergeNotifications(fresh, []);
                pruned = true;
            }
        }

        if (isBlueskyOnly) {
            return { notifications, groups: applyLedgerToFeed(feed, notifications) };
        }

        cursors = pruned ? null : readSourceCursors(column);
        if (!cursors) {
            cursors = {};
            for (const page of pages) {
                cursors[page.source] = cursorFromPage(page, filterNotifications(page.items, filter, filterOpts).length, onlyUnread);
            }
        }
        return { notifications, groups: applyLedgerToFeed(feed, visibleNotifications(column, notifications, cursors)) };
    }, opts.signal);

    if (!committed) {
        return { newestIndexedAt: undefined, pruned: false };
    }

    if (cursors) {
        writeSourceCursors(column, cursors);
    } else if (pruned || recovered) {
        column.data.cursor = pages[0].cursor;
    }
    if (pruned) {
        ledger.epoch += 1;
    }
    recordFetch(ledger, filter, pages, seq, startedAt, committed.resolved);

    return { newestIndexedAt: committed.notifications[0]?.indexedAt, pruned: pruned || recovered };
}

function recordFetch(
    ledger: NotificationLedger,
    filter: string[],
    pages: SourcePage[],
    seq: number,
    startedAt: number,
    resolved: boolean,
): void {
    ledger.fetchedReasons = [...filter];
    ledger.loadFailed = false;
    ledger.fetchedAt = Math.max(ledger.fetchedAt ?? 0, startedAt);

    for (const page of pages) {
        if (resolved) {
            ledger.fetchedSeq[page.source] = Math.max(ledger.fetchedSeq[page.source] ?? 0, seq);
        }
        if (page.source === 'bluesky' && page.newest) {
            ledger.newestFetchedAt = Math.max(ledger.newestFetchedAt ?? 0, Date.parse(page.newest));
        }
    }
}

export async function loadMoreNotificationColumn(ctx: NotificationCtx): Promise<'loaded' | 'complete'> {
    const ledger = getNotificationLedger(ctx.column.id);
    const epoch = ledger.epoch;

    try {
        return notificationSourceMode(ctx.column) === 'bluesky'
            ? await loadMoreBlueskyColumn(ctx)
            : await loadMoreSourcesColumn(ctx);
    } catch (e) {
        if (!ledger.fetchedReasons && ledger.epoch === epoch) {
            ledger.loadFailed = true;
        }
        throw e;
    }
}

async function loadMoreBlueskyColumn(ctx: NotificationCtx): Promise<'loaded' | 'complete'> {
    const { column } = ctx;

    const filter = ensureNotificationFilter(column);
    const ledger = getNotificationLedger(column.id);
    const epoch = ledger.epoch;
    const isFirstPage = !column.data.cursor;
    const seq = nextRequestSeq();
    const startedAt = Date.now();

    const page = await fetchSourcePage(ctx, 'bluesky', filter, column.data.cursor as string | undefined);

    if (ledger.epoch !== epoch) {
        return 'complete';
    }

    const onlyUnread = column.settings?.onlyShowUnread === true;
    const items = filterNotifications(page.items, filter, {
        onlyUnread,
        followingOnly: column.settings?.notificationPriority === true,
    });
    let added = 0;

    const committed = await commitNotifications(ctx, ledger, epoch, (existing, feed) => {
        const knownUris = new Set(existing.map(item => item.uri));
        const pageItems = items.filter(item => !knownUris.has(item.uri));
        const notifications = [...existing, ...pageItems];
        added = pageItems.length;
        return { notifications, groups: applyLedgerToFeed(feed, notifications) };
    });

    if (!committed) {
        return 'complete';
    }

    column.data.cursor = page.cursor;
    if (isFirstPage) {
        recordFetch(ledger, filter, [page], seq, startedAt, committed.resolved);
    } else {
        ledger.fetchedReasons = [...filter];
    }

    return page.cursor && (onlyUnread ? added : page.rawCount) ? 'loaded' : 'complete';
}

function newestMochottIndexedAt(items: NotificationView[]): string | undefined {
    let newest: string | undefined;
    let newestTime = -Infinity;
    for (const item of items) {
        if (!item.mochott) {
            continue;
        }
        const time = Date.parse(item.indexedAt);
        if (time > newestTime) {
            newestTime = time;
            newest = item.indexedAt;
        }
    }
    return newest;
}

async function markSourceSeen(ctx: NotificationCtx, source: NotificationSource, scope: 'shown' | 'all'): Promise<boolean> {
    const { column, _agent } = ctx;

    if (source === 'bluesky') {
        const { fetchedAt, newestFetchedAt } = getNotificationLedger(column.id);
        const seenAt = scope === 'shown' && fetchedAt ? Math.max(fetchedAt, newestFetchedAt ?? 0) : Date.now();
        await _agent.xrpc.post('app.bsky.notification.updateSeen', { seenAt: new Date(seenAt).toISOString() });
    } else if (scope === 'all') {
        await updateMochottSeen(_agent);
    } else {
        const seenAt = newestMochottIndexedAt(getNotificationLedger(column.id).notifications);
        if (!seenAt) {
            return false;
        }
        await updateMochottSeen(_agent, seenAt);
    }

    clearSourceUnreadCount(column.did, source);
    return true;
}

export async function markNotificationsSeen(ctx: NotificationCtx): Promise<void> {
    const { column } = ctx;
    let marked = false;

    await Promise.all(notificationSources(column).map(async source => {
        try {
            if (await markSourceSeen(ctx, source, 'shown')) {
                marked = true;
            }
        } catch (e) {
            console.error(e);
        }
    }));

    if (marked) {
        column.unreadCount = columnUnreadCount(column);
    }
}

export async function markAllNotificationsRead(ctx: NotificationCtx): Promise<void> {
    const { column } = ctx;
    const sources = notificationSources(column);

    const results = await Promise.allSettled(sources.map(source => markSourceSeen(ctx, source, 'all')));
    const marked = new Set(sources.filter((_, i) => results[i].status === 'fulfilled'));

    for (const result of results) {
        if (result.status === 'rejected') {
            if (!marked.size) {
                throw result.reason;
            }
            console.error(result.reason);
        }
    }

    column.unreadCount = columnUnreadCount(column);

    const ledger = getNotificationLedger(column.id);
    await commitNotifications(ctx, ledger, ledger.epoch, (existing, feed) => {
        const notifications = existing.map(item =>
            item.isRead || !marked.has(sourceOf(item)) ? item : { ...item, isRead: true });
        return { notifications, groups: applyLedgerToFeed(feed, visibleNotifications(column, notifications)) };
    });
}

interface SourceCursor {
    cursor?: string;
    oldest?: string;
    done: boolean;
}

type SourceCursors = Partial<Record<NotificationSource, SourceCursor>>;

interface SourcePage {
    source: NotificationSource;
    items: NotificationView[];
    rawCount: number;
    cursor?: string;
    oldest?: string;
    newest?: string;
}

interface FetchOptions {
    since?: number;
    signal?: AbortSignal;
}

function sourceOf(item: NotificationView): NotificationSource {
    return item.mochott ? 'mochott' : 'bluesky';
}

function byNewest(a: NotificationView, b: NotificationView): number {
    return Date.parse(b.indexedAt) - Date.parse(a.indexedAt);
}

function readSourceCursors(column: Column): SourceCursors | null {
    const raw = column.data?.cursor;
    if (typeof raw !== 'string' || !raw.startsWith('{')) {
        return null;
    }
    try {
        return JSON.parse(raw) as SourceCursors;
    } catch {
        return null;
    }
}

function writeSourceCursors(column: Column, cursors: SourceCursors): void {
    column.data.cursor = JSON.stringify(cursors);
}

function cursorFromPage(page: SourcePage, pageCount: number, onlyUnread: boolean, prior?: SourceCursor): SourceCursor {
    return {
        cursor: page.cursor,
        oldest: page.oldest ?? prior?.oldest,
        done: !page.cursor || page.rawCount === 0 || (onlyUnread && pageCount === 0),
    };
}

function visibleCutoff(cursors: SourceCursors | null): number {
    let cutoff = -Infinity;
    if (!cursors) {
        return cutoff;
    }
    for (const state of Object.values(cursors)) {
        if (state && !state.done && state.oldest) {
            const time = Date.parse(state.oldest);
            if (time > cutoff) {
                cutoff = time;
            }
        }
    }
    return cutoff;
}

function visibleNotifications(column: Column, items: NotificationView[], cursors: SourceCursors | null = readSourceCursors(column)): NotificationView[] {
    if (notificationSourceMode(column) !== 'all') {
        return items;
    }
    const cutoff = visibleCutoff(cursors);
    return cutoff === -Infinity ? items : items.filter(item => Date.parse(item.indexedAt) >= cutoff);
}

async function fetchBlueskyPage(ctx: NotificationCtx, filter: string[], cursor: string | undefined, opts: FetchOptions): Promise<SourcePage> {
    const { column, _agent } = ctx;
    const raw: any[] = [];
    let nextCursor = cursor || undefined;

    for (let i = 0; i <= NOTIFICATION_GAP_MAX_REQUESTS; i++) {
        const res = await _agent.xrpc.get('app.bsky.notification.listNotifications', {
            limit: i === 0 ? NOTIFICATION_FETCH_LIMIT : NOTIFICATION_GAP_LIMIT,
            cursor: nextCursor ?? '',
            reasons: filter,
            ...(column.settings?.notificationPriority ? { priority: true } : {}),
        }, { signal: opts.signal });
        const items = res.notifications ?? [];
        raw.push(...items);
        nextCursor = res.cursor;

        if (opts.since === undefined || !nextCursor || !items.length || Date.parse(items[items.length - 1].indexedAt) <= opts.since) {
            break;
        }
    }

    return {
        source: 'bluesky',
        items: raw.map(projectNotification),
        rawCount: raw.length,
        cursor: nextCursor,
        oldest: raw[raw.length - 1]?.indexedAt,
        newest: raw[0]?.indexedAt,
    };
}

async function fetchSourcePage(ctx: NotificationCtx, source: NotificationSource, filter: string[], cursor: string | undefined, opts: FetchOptions = {}): Promise<SourcePage> {
    if (source === 'bluesky') {
        return fetchBlueskyPage(ctx, filter, cursor, opts);
    }

    const types = mochottTypesFor(filter);
    if (!types.length) {
        return { source, items: [], rawCount: 0 };
    }

    const res = await listMochottNotifications(ctx._agent, {
        limit: NOTIFICATION_FETCH_LIMIT,
        ...(cursor ? { cursor } : {}),
        types,
    }, opts.signal);
    const raw = res.notifications ?? [];
    return {
        source,
        items: raw.map(projectMochottNotification).filter((item): item is NotificationView => item !== null),
        rawCount: raw.length,
        cursor: res.cursor,
        oldest: raw[raw.length - 1]?.createdAt,
    };
}

async function fetchSourcePages(
    ctx: NotificationCtx,
    targets: NotificationSource[],
    filter: string[],
    cursors: SourceCursors | null,
    requireAny: boolean,
    opts: FetchOptions = {},
): Promise<SourcePage[]> {
    const tolerant = notificationSources(ctx.column).length > 1;
    const settled = await Promise.allSettled(targets.map(source => fetchSourcePage(ctx, source, filter, cursors?.[source]?.cursor, opts)));
    const pages: SourcePage[] = [];
    let failure: unknown;
    for (const result of settled) {
        if (result.status === 'fulfilled') {
            pages.push(result.value);
        } else if (!tolerant) {
            throw result.reason;
        } else {
            failure ??= result.reason;
            console.error(result.reason);
        }
    }
    if (requireAny && !pages.length && failure !== undefined) {
        throw failure;
    }
    return pages;
}

async function loadMoreSourcesColumn(ctx: NotificationCtx): Promise<'loaded' | 'complete'> {
    const { column } = ctx;

    const filter = ensureNotificationFilter(column);
    const ledger = getNotificationLedger(column.id);
    const epoch = ledger.epoch;
    const sources = notificationSources(column);
    const cursors = readSourceCursors(column) ?? {};

    const pending = sources.filter(source => !cursors[source]?.done);
    if (!pending.length) {
        return 'complete';
    }
    const unfetched = pending.filter(source => !cursors[source]?.oldest);
    const targets = unfetched.length
        ? unfetched
        : [pending.reduce((a, b) => Date.parse(cursors[b]!.oldest!) > Date.parse(cursors[a]!.oldest!) ? b : a)];

    const isFirstPage = !ledger.fetchedReasons;
    const seq = nextRequestSeq();
    const startedAt = Date.now();
    const pages = await fetchSourcePages(ctx, targets, filter, cursors, isFirstPage);

    if (ledger.epoch !== epoch) {
        return 'complete';
    }

    const onlyUnread = column.settings?.onlyShowUnread === true;
    const filterOpts = { onlyUnread, followingOnly: column.settings?.notificationPriority === true };
    const knownUris = new Set(ledger.notifications.map(item => item.uri));
    const fetched = new Set(pages.map(page => page.source));
    const pageItems: NotificationView[] = [];

    for (const page of pages) {
        const items = filterNotifications(page.items, filter, filterOpts).filter(item => !knownUris.has(item.uri));
        pageItems.push(...items);
        cursors[page.source] = cursorFromPage(page, items.length, onlyUnread, cursors[page.source]);
    }
    for (const source of targets) {
        if (!fetched.has(source)) {
            cursors[source] = { ...cursors[source], done: true };
        }
    }

    const committed = await commitNotifications(ctx, ledger, epoch, (existing, feed) => {
        const known = new Set(existing.map(item => item.uri));
        const notifications = [...existing, ...pageItems.filter(item => !known.has(item.uri))].sort(byNewest);
        return { notifications, groups: applyLedgerToFeed(feed, visibleNotifications(column, notifications, cursors)) };
    });

    if (!committed) {
        return 'complete';
    }

    writeSourceCursors(column, cursors);
    if (isFirstPage) {
        recordFetch(ledger, filter, pages, seq, startedAt, committed.resolved);
    } else {
        ledger.fetchedReasons = [...filter];
    }

    return sources.some(source => !cursors[source]?.done) ? 'loaded' : 'complete';
}
