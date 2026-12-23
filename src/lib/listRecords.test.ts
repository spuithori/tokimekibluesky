import { describe, expect, it, vi } from 'vitest';
import { applyWrites, fetchList, getOwnRecord, memberWrites, patchWrite, type RepoWrite } from './listRecords';

const LIST = 'at://did:plc:me/app.bsky.graph.list/l1';
const item = (n: number, did = `did:plc:${n}`) => ({ uri: `at://did:plc:me/app.bsky.graph.listitem/i${n}`, subject: { did, handle: `${n}.test` } }) as any;
const fakeAgent = (get: any, post: any = vi.fn()) => ({ did: () => 'did:plc:me', xrpc: { get, post } });

describe('listRecords', () => {
    it('reads every page of the list', async () => {
        const get = vi.fn(async (_: string, params: any) => params.cursor
            ? { list: { name: 'L' }, items: [item(2)] }
            : { list: { name: 'L' }, items: [item(1)], cursor: 'next' });
        const res = await fetchList(fakeAgent(get), LIST);
        expect(res.items.map((i) => i.subject.did)).toEqual(['did:plc:1', 'did:plc:2']);
    });

    it('deletes only loaded members that were removed, including duplicate items', () => {
        const writes = memberWrites(LIST, [item(1), item(2), item(3, 'did:plc:2')], [{ did: 'did:plc:1' }, { did: 'did:plc:9' }]);
        expect(writes.map((w) => [w.$type.split('#')[1], w.rkey ?? w.value?.subject])).toEqual([['delete', 'i2'], ['delete', 'i3'], ['create', 'did:plc:9']]);
    });

    it('keeps the fields it does not patch', async () => {
        const value = { name: 'old', purpose: 'p', description: 'd', createdAt: 't' };
        const write = await patchWrite(fakeAgent(vi.fn(async () => ({ value }))), LIST, 'app.bsky.graph.list', { name: 'new' });
        expect(write).toMatchObject({ rkey: 'l1', value: { ...value, name: 'new' } });
    });

    it('treats only RecordNotFound as a missing record', async () => {
        const failing = (error: string) => fakeAgent(vi.fn(async () => { throw Object.assign(new Error(error), { status: 400, error }); }));
        await expect(getOwnRecord(failing('RecordNotFound'), 'c', 'self')).resolves.toBeUndefined();
        await expect(getOwnRecord(failing('InvalidToken'), 'c', 'self')).rejects.toThrow('InvalidToken');
    });

    it('splits writes at the PDS limit and sends nothing when there is no change', async () => {
        const post = vi.fn(async (_nsid: string, _data: any) => undefined);
        const agent = fakeAgent(vi.fn(), post);
        await applyWrites(agent, []);
        expect(post).not.toHaveBeenCalled();
        await applyWrites(agent, Array.from({ length: 401 }, () => ({ $type: 'x', collection: 'c' }) as RepoWrite));
        expect(post.mock.calls.map((call) => call[1].writes.length)).toEqual([200, 200, 1]);
    });
});
