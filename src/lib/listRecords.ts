import type { ListItemView, ListView } from '$lib/types/atproto';

export const LIST_COLLECTION = 'app.bsky.graph.list';
export const LIST_ITEM_COLLECTION = 'app.bsky.graph.listitem';
export const STARTER_PACK_COLLECTION = 'app.bsky.graph.starterpack';

const MAX_WRITES = 200;

export type RepoWrite = { $type: string; collection: string; rkey?: string; value?: Record<string, any> };

export function rkeyOf(uri: string): string {
    return uri.split('/').pop() ?? '';
}

export async function fetchList(agent: any, uri: string): Promise<{ list: ListView; items: ListItemView[] }> {
    let list: ListView | undefined;
    let cursor: string | undefined;
    const items: ListItemView[] = [];

    do {
        const res = await agent.xrpc.get('app.bsky.graph.getList', { list: uri, limit: 100, cursor });
        list ??= res.list;
        items.push(...res.items);
        cursor = res.cursor;
    } while (cursor);

    return { list: list as ListView, items };
}

export async function fetchListItemUris(agent: any, listUri: string): Promise<string[]> {
    let cursor: string | undefined;
    const uris: string[] = [];

    do {
        const res = await agent.xrpc.get('com.atproto.repo.listRecords', {
            collection: LIST_ITEM_COLLECTION,
            repo: agent.did(),
            limit: 100,
            cursor,
        });
        for (const record of res.records) {
            if (record.value?.list === listUri) {
                uris.push(record.uri);
            }
        }
        cursor = res.cursor;
    } while (cursor);

    return uris;
}

export async function getOwnRecord(agent: any, collection: string, rkey: string): Promise<Record<string, any> | undefined> {
    try {
        const res = await agent.xrpc.get('com.atproto.repo.getRecord', { repo: agent.did(), collection, rkey });
        return res.value;
    } catch (e: any) {
        if (e?.error === 'RecordNotFound') {
            return undefined;
        }
        throw e;
    }
}

export async function patchWrite(agent: any, uri: string, collection: string, patch: Record<string, any>): Promise<RepoWrite> {
    const rkey = rkeyOf(uri);
    const record = await getOwnRecord(agent, collection, rkey);
    if (!record) {
        throw new Error('Record not found');
    }
    return { $type: 'com.atproto.repo.applyWrites#update', collection, rkey, value: { ...record, ...patch } };
}

export function deleteWrite(collection: string, uri: string): RepoWrite {
    return { $type: 'com.atproto.repo.applyWrites#delete', collection, rkey: rkeyOf(uri) };
}

export function uniqueSubjects(items: ListItemView[]): ListItemView['subject'][] {
    return [...new Map(items.map((item) => [item.subject.did, item.subject])).values()];
}

export function memberWrites(listUri: string, items: ListItemView[], members: { did: string }[]): RepoWrite[] {
    const kept = new Set(members.map((member) => member.did));
    const known = new Set(items.map((item) => item.subject.did));
    const createdAt = new Date().toISOString();

    return [
        ...items
            .filter((item) => !kept.has(item.subject.did))
            .map((item) => deleteWrite(LIST_ITEM_COLLECTION, item.uri)),
        ...members
            .filter((member) => !known.has(member.did))
            .map((member) => ({
                $type: 'com.atproto.repo.applyWrites#create',
                collection: LIST_ITEM_COLLECTION,
                value: { $type: LIST_ITEM_COLLECTION, subject: member.did, list: listUri, createdAt },
            })),
    ];
}

export async function applyWrites(agent: any, writes: RepoWrite[]): Promise<void> {
    for (let i = 0; i < writes.length; i += MAX_WRITES) {
        await agent.xrpc.post('com.atproto.repo.applyWrites', {
            repo: agent.did(),
            writes: writes.slice(i, i + MAX_WRITES),
        });
    }
}
