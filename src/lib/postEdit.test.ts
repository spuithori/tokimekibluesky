import {afterEach, describe, expect, it, vi} from 'vitest';
import {
    accountEditWaitDays,
    buildEditedRecord,
    canAddSelfLabels,
    EDIT_WINDOW_MS,
    editTimeRemaining,
    isEditablePost,
    isSameRecord,
    loadPostEditTarget,
    PostEditError,
    submitPostEdit,
    withAddedSelfLabels,
} from './postEdit';

function appViewEditTree(record: Record<string, any>): unknown {
    const tree = structuredClone(record);
    delete tree.$type;
    delete tree.text;
    delete tree.langs;
    delete tree.labels;
    delete tree.facets;
    const strip = (value: any): any => {
        if (Array.isArray(value)) {
            const items = value.map(strip);
            return items.length ? items : undefined;
        }
        if (value && typeof value === 'object') {
            const out: Record<string, any> = {};
            for (const [key, child] of Object.entries(value)) {
                if (key === 'alt') continue;
                const pruned = strip(child);
                if (pruned !== undefined) out[key] = pruned;
            }
            return Object.keys(out).length ? out : undefined;
        }
        return value;
    };
    return strip(tree);
}

function appViewAccepts(previous: Record<string, any>, next: Record<string, any>): boolean {
    if (!isSameRecord(appViewEditTree(previous), appViewEditTree(next))) {
        return false;
    }
    const labelsOf = (r: Record<string, any>) => new Set((r.labels?.values ?? []).map((l: any) => l.val));
    const after = labelsOf(next);
    return [...labelsOf(previous)].every(val => after.has(val));
}

const link = (uri: string, byteStart: number, byteEnd: number) => ({
    $type: 'app.bsky.richtext.facet',
    index: {byteStart, byteEnd},
    features: [{$type: 'app.bsky.richtext.facet#link', uri}],
});
const tag = (value: string, byteStart: number, byteEnd: number) => ({
    index: {byteStart, byteEnd},
    features: [{tag: value, $type: 'app.bsky.richtext.facet#tag'}],
});

const imageBlob = {$type: 'blob', ref: {$link: 'bafkreiexample'}, mimeType: 'image/webp', size: 100};

const original = {
    $type: 'app.bsky.feed.post',
    text: 'hello #a https://example.com',
    facets: [link('https://example.com', 9, 28), tag('a', 6, 8)],
    createdAt: '2026-12-16T00:00:00.000Z',
    langs: ['ja'],
    via: 'TOKIMEKI',
    'tech.tokimeki.whisper.expiredAt': '2026-12-16T01:00:00.000Z',
    embed: {
        $type: 'app.bsky.embed.recordWithMedia',
        record: {$type: 'app.bsky.embed.record', record: {uri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'bafyq'}},
        media: {
            $type: 'app.bsky.embed.images',
            images: [
                {image: imageBlob, alt: 'old one', aspectRatio: {width: 1, height: 1}},
                {image: imageBlob, alt: '', aspectRatio: {width: 2, height: 1}},
            ],
        },
    },
};

describe('buildEditedRecord', () => {
    it('produces a record the AppView accepts as an edit', () => {
        const next = buildEditedRecord(original, {
            text: 'hello there #b https://example.org #c',
            facets: [tag('b', 12, 14), link('https://example.org', 15, 34), tag('c', 35, 37)],
            langs: ['en'],
            alts: ['new one', 'second'],
            labels: ['graphic-media'],
        });
        expect(appViewAccepts(original, next)).toBe(true);
        expect(next.via).toBe('TOKIMEKI');
        expect(next['tech.tokimeki.whisper.expiredAt']).toBe(original['tech.tokimeki.whisper.expiredAt']);
        expect(next.createdAt).toBe(original.createdAt);
        expect(next.embed.media.images.map((i: any) => i.alt)).toEqual(['new one', 'second']);
        expect(next.labels.values).toEqual([{val: 'graphic-media'}]);
    });

    it('never drops a self-label the post already has', () => {
        const labelled = {...original, labels: {$type: 'com.atproto.label.defs#selfLabels', values: [{val: 'porn'}]}};
        const next = buildEditedRecord(labelled, {langs: ['ja'], alts: [], labels: []});
        expect(next.labels).toEqual(labelled.labels);
        expect(withAddedSelfLabels(labelled, ['porn', 'nudity'])!.values).toEqual([{val: 'porn'}, {val: 'nudity'}]);
    });

    it('leaves the record untouched when nothing changed', () => {
        const next = buildEditedRecord(original, {langs: ['ja'], alts: ['old one', ''], labels: []});
        expect(isSameRecord(next, original)).toBe(true);
    });

    it('sets alt text on gallery items that carry it', () => {
        const gallery = {
            ...original,
            embed: {
                $type: 'app.bsky.embed.gallery',
                items: [
                    {$type: 'app.bsky.embed.gallery#image', image: imageBlob, alt: 'a'},
                    {$type: 'app.bsky.embed.gallery#image', image: imageBlob, alt: 'b'},
                ],
            },
        };
        const next = buildEditedRecord(gallery, {langs: ['ja'], alts: ['a', 'B'], labels: []});
        expect(next.embed.items.map((i: any) => i.alt)).toEqual(['a', 'B']);
        expect(appViewAccepts(gallery, next)).toBe(true);
    });
});

describe('edit eligibility', () => {
    const now = Date.parse('2026-12-16T00:10:00.000Z');
    const post = (overrides: Record<string, any> = {}) => ({
        uri: 'at://did:plc:me/app.bsky.feed.post/1',
        cid: 'bafy',
        author: {did: 'did:plc:me', handle: 'me.test'},
        record: {$type: 'app.bsky.feed.post', text: 'hi'},
        indexedAt: new Date(now - 60_000).toISOString(),
        ...overrides,
    });
    const own = new Set(['did:plc:me']);

    it('is open for the author within the window, once', () => {
        expect(isEditablePost(post() as any, own, now)).toBe(true);
        expect(isEditablePost(post({editedAt: new Date(now).toISOString()}) as any, own, now)).toBe(false);
        expect(isEditablePost(post() as any, new Set(['did:plc:other']), now)).toBe(false);
        expect(isEditablePost(post({indexedAt: new Date(now - EDIT_WINDOW_MS).toISOString()}) as any, own, now)).toBe(false);
    });

    it('excludes long posts, whose body lives in mochott', () => {
        const long = post({record: {$type: 'app.bsky.feed.post', text: 'hi', 'site.mochott.longPost': {uri: 'at://x', cid: 'y'}}});
        expect(isEditablePost(long as any, own, now)).toBe(false);
    });

    it('counts the window from when the AppView indexed the post', () => {
        expect(editTimeRemaining(new Date(now - 60_000).toISOString(), now)).toBe(EDIT_WINDOW_MS - 60_000);
        expect(editTimeRemaining('not a date', now)).toBe(0);
    });

    it('asks accounts younger than seven days to wait', () => {
        expect(accountEditWaitDays(new Date(now - 6.5 * 24 * 3600_000).toISOString(), now)).toBe(1);
        expect(accountEditWaitDays(new Date(now - 8 * 24 * 3600_000).toISOString(), now)).toBe(0);
        expect(accountEditWaitDays(undefined, now)).toBe(0);
    });

    it('offers content warnings only on posts with media or a link card', () => {
        expect(canAddSelfLabels(original)).toBe(true);
        expect(canAddSelfLabels({$type: 'app.bsky.feed.post', text: 'x'})).toBe(false);
    });
});

describe('an AppView that does not take the edit', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const uri = 'at://did:plc:strict/app.bsky.feed.post/1';
    const view = {
        uri,
        cid: 'bafyold',
        author: {did: 'did:plc:strict', handle: 'strict.test'},
        record: {$type: 'app.bsky.feed.post', text: 'hi', createdAt: '2026-12-16T00:00:00.000Z'},
        indexedAt: new Date().toISOString(),
    };
    const own = new Set(['did:plc:strict']);

    function agentWith(pds: {cid: string; value: Record<string, unknown>}) {
        const calls: string[] = [];
        const agent = {
            xrpc: {
                post: async (nsid: string, body: any) => {
                    calls.push(nsid);
                    pds.cid = 'bafynew';
                    pds.value = body.record;
                    return {uri, cid: pds.cid};
                },
                get: async (nsid: string) => {
                    calls.push(nsid);
                    if (nsid === 'com.atproto.repo.getRecord') return {uri, cid: pds.cid, value: pds.value};
                    if (nsid === 'app.bsky.actor.getProfile') return {createdAt: '2025-01-01T00:00:00.000Z'};
                    return {posts: [view]};
                },
            },
        };
        return {agent: agent as any, calls};
    }

    it('reports the edit as unconfirmed, stops offering another edit, and explains the gap when reopened', async () => {
        vi.useFakeTimers();
        const pds = {cid: 'bafyold', value: view.record as Record<string, unknown>};
        const {agent, calls} = agentWith(pds);

        const target = await loadPostEditTarget(agent, view as any);
        expect(isEditablePost(view as any, own)).toBe(true);

        const saving = submitPostEdit(agent, target, {text: 'hi there', langs: [], alts: [], labels: []});
        const failure = saving.catch(e => e);
        await vi.runAllTimersAsync();
        const error = await failure;

        expect(error).toBeInstanceOf(PostEditError);
        expect(error.reason).toBe('notConfirmed');
        expect(calls.filter(nsid => nsid === 'app.bsky.feed.getPosts').length).toBeGreaterThan(1);
        expect(isEditablePost(view as any, own)).toBe(false);

        const reopened = await loadPostEditTarget(agent, view as any).catch(e => e);
        expect(reopened.reason).toBe('notReflected');
    });
});
