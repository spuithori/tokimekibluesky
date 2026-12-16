import {SvelteSet} from 'svelte/reactivity';
import type {Agent} from '$lib/agent';
import type {PostView} from '$lib/types/atproto';
import {
    AppBskyEmbedExternal,
    AppBskyEmbedGallery,
    AppBskyEmbedImages,
    AppBskyEmbedRecordWithMedia,
    AppBskyEmbedVideo,
} from '$lib/atproto-guards';
import {getViewImages} from '$lib/components/post/embedImages';
import {detectRichTextWithEditorJson} from '$lib/components/editor/richtext';
import {LONG_POST_FIELD} from '$lib/chotto/chotto';

export const EDIT_WINDOW_MS = 5 * 60_000;
export const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const CONFIRM_DELAYS_MS = [500, 1000, 1000, 1500, 2000, 2000, 3000, 4000];
const POST_COLLECTION = 'app.bsky.feed.post';
const SELF_LABELS_TYPE = 'com.atproto.label.defs#selfLabels';

export type PostEditFailure = 'changed' | 'notReflected' | 'expired' | 'accountTooNew' | 'unchanged' | 'notConfirmed';

const submittedEdits = new SvelteSet<string>();

export class PostEditError extends Error {
    readonly reason: PostEditFailure;
    readonly days: number;

    constructor(reason: PostEditFailure, days = 0) {
        super(reason);
        this.name = 'PostEditError';
        this.reason = reason;
        this.days = days;
    }
}

export type EditImage = {
    id: string;
    alt: string;
    base64: string;
};

export type PostEditTarget = {
    uri: string;
    cid: string;
    did: string;
    indexedAt: string;
    record: AnyRecord;
    images: EditImage[];
    videoThumb?: string;
    lockedLabels: string[];
    canLabel: boolean;
    embed?: AnyRecord;
};

type AnyRecord = Record<string, any>;
type FacetIndex = { byteStart: number; byteEnd: number };
type Facet = { index: FacetIndex; features: unknown[] } & Record<string, unknown>;
type AltItem = { alt?: unknown } & Record<string, unknown>;

export function agentForDid(agents: Map<unknown, Agent>, did: string): Agent | undefined {
    for (const agent of agents.values()) {
        if (agent.did() === did) {
            return agent;
        }
    }
    return undefined;
}

export function editTimeRemaining(indexedAt: string, now: number = Date.now()): number {
    const postedAt = new Date(indexedAt).getTime();
    if (Number.isNaN(postedAt)) {
        return 0;
    }
    return Math.max(0, postedAt + EDIT_WINDOW_MS - now);
}

export function formatEditRemaining(ms: number): string {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function accountEditWaitDays(accountCreatedAt: string | undefined, now: number = Date.now()): number {
    if (!accountCreatedAt) {
        return 0;
    }
    const createdAt = new Date(accountCreatedAt).getTime();
    if (Number.isNaN(createdAt)) {
        return 0;
    }
    const remaining = createdAt + MIN_ACCOUNT_AGE_MS - now;
    return remaining > 0 ? Math.ceil(remaining / DAY_MS) : 0;
}

export function isEditablePost(post: PostView | undefined, ownDids: Set<string>, now: number = Date.now()): boolean {
    if (!post || post.editedAt || submittedEdits.has(post.uri) || !ownDids.has(post.author?.did)) {
        return false;
    }
    const record = post.record;
    if (record?.$type !== POST_COLLECTION || record[LONG_POST_FIELD]) {
        return false;
    }
    return editTimeRemaining(post.indexedAt, now) > 0;
}

function stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    if (value && typeof value === 'object') {
        const entries = Object.keys(value as Record<string, unknown>)
            .sort()
            .map(key => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`);
        return `{${entries.join(',')}}`;
    }
    return JSON.stringify(value);
}

function getRecordMedia(embed: any) {
    return AppBskyEmbedRecordWithMedia.isMain(embed) ? embed.media : embed;
}

function getViewMedia(embed: any) {
    return AppBskyEmbedRecordWithMedia.isView(embed) ? embed.media : embed;
}

function hasAlt(item: AltItem): boolean {
    return typeof item?.alt === 'string';
}

function getRecordAltItems(embed: any): AltItem[] {
    const media = getRecordMedia(embed);
    if (AppBskyEmbedImages.isMain(media)) {
        return media.images ?? [];
    }
    if (AppBskyEmbedGallery.isMain(media)) {
        return (media.items ?? []).filter(hasAlt);
    }
    return [];
}

export function getRecordAlts(record: AnyRecord | undefined): string[] {
    return getRecordAltItems(record?.embed).map(item => String(item.alt ?? ''));
}

export function getViewMediaEmbed(embed: AnyRecord | undefined) {
    return getViewMedia(embed);
}

function setAlts<T extends AltItem>(items: T[], alts: string[]): T[] {
    let i = 0;
    return items.map(item => {
        if (!hasAlt(item)) {
            return item;
        }
        const alt = alts[i++];
        return alt === undefined || alt === item.alt ? item : {...item, alt};
    });
}

export function withImageAltText(embed: any, alts: string[]): any {
    const media = getRecordMedia(embed);
    let next = media;
    if (AppBskyEmbedImages.isMain(media)) {
        next = {...media, images: setAlts(media.images ?? [], alts)};
    } else if (AppBskyEmbedGallery.isMain(media)) {
        next = {...media, items: setAlts(media.items ?? [], alts)};
    }
    if (next === media) {
        return embed;
    }
    return AppBskyEmbedRecordWithMedia.isMain(embed) ? {...embed, media: next} : next;
}

export function getSelfLabelValues(record: AnyRecord): string[] {
    const labels = record?.labels;
    if (labels?.$type !== SELF_LABELS_TYPE || !Array.isArray(labels.values)) {
        return [];
    }
    return labels.values
        .map((label: { val?: unknown }) => label?.val)
        .filter((val: unknown): val is string => typeof val === 'string');
}

export function canAddSelfLabels(record: AnyRecord): boolean {
    if (record?.labels && record.labels.$type !== SELF_LABELS_TYPE) {
        return false;
    }
    const media = getRecordMedia(record?.embed);
    return AppBskyEmbedImages.isMain(media)
        || AppBskyEmbedGallery.isMain(media)
        || media?.$type === 'app.bsky.embed.video'
        || AppBskyEmbedExternal.isMain(media);
}

export function withAddedSelfLabels(record: AnyRecord, labels: string[]): AnyRecord | undefined {
    const existing = record?.labels?.$type === SELF_LABELS_TYPE && Array.isArray(record.labels.values)
        ? record.labels.values
        : [];
    const present = new Set(getSelfLabelValues(record));
    const added = [...new Set(labels)].filter(val => !present.has(val));
    if (!added.length) {
        return record?.labels;
    }
    return {
        $type: SELF_LABELS_TYPE,
        values: [...existing, ...added.map(val => ({val}))],
    };
}

export type PostEditInput = {
    text?: string;
    facets?: Facet[];
    langs: string[];
    alts: string[];
    labels: string[];
};

export function buildEditedRecord(original: AnyRecord, input: PostEditInput): AnyRecord {
    const record: AnyRecord = {...original};

    if (input.text !== undefined) {
        record.text = input.text;
        if (input.facets?.length) {
            record.facets = input.facets;
        } else {
            delete record.facets;
        }
    }

    if (input.langs.length) {
        record.langs = input.langs;
    } else {
        delete record.langs;
    }

    if (original.embed) {
        record.embed = withImageAltText(original.embed, input.alts);
    }

    const labels = withAddedSelfLabels(original, input.labels);
    if (labels) {
        record.labels = labels;
    } else {
        delete record.labels;
    }

    return record;
}

export function isSameRecord(a: unknown, b: unknown): boolean {
    return stableStringify(a) === stableStringify(b);
}

export async function resolveEditedText(agent: Agent, original: AnyRecord, text: string, json: unknown): Promise<{ text?: string; facets?: Facet[] }> {
    if (text === original.text) {
        return {};
    }
    const rt = await detectRichTextWithEditorJson(agent, text, json);
    return {text: rt.text, facets: rt.facets as Facet[] | undefined};
}

function rkeyOf(uri: string): string {
    return uri.split('/').pop() ?? '';
}

function buildEditImages(record: AnyRecord, view: AnyRecord | undefined): EditImage[] {
    const thumbs = getViewImages(getViewMedia(view));
    return getRecordAltItems(record.embed).map((item, i) => ({
        id: `edit-${i}`,
        alt: String(item.alt ?? ''),
        base64: thumbs[i]?.thumb ?? '',
    }));
}

export async function loadPostEditTarget(agent: Agent, post: PostView): Promise<PostEditTarget> {
    const did = post.author.did;
    const [current, profile] = await Promise.all([
        agent.xrpc.get('com.atproto.repo.getRecord', {repo: did, collection: POST_COLLECTION, rkey: rkeyOf(post.uri)}),
        agent.xrpc.get('app.bsky.actor.getProfile', {actor: did}),
    ]);

    if (current.cid !== post.cid) {
        throw new PostEditError('notReflected');
    }
    if (current.value?.$type !== POST_COLLECTION) {
        throw new PostEditError('changed');
    }

    const waitDays = accountEditWaitDays(profile?.createdAt as string | undefined);
    if (waitDays > 0) {
        throw new PostEditError('accountTooNew', waitDays);
    }

    if (editTimeRemaining(post.indexedAt) === 0) {
        throw new PostEditError('expired');
    }

    const record = current.value;
    const viewMedia = getViewMedia(post.embed);

    return {
        uri: post.uri,
        cid: post.cid,
        did,
        indexedAt: post.indexedAt,
        record,
        images: buildEditImages(record, post.embed),
        videoThumb: AppBskyEmbedVideo.isView(viewMedia) ? viewMedia.thumbnail : undefined,
        lockedLabels: getSelfLabelValues(record),
        canLabel: canAddSelfLabels(record),
        embed: post.embed,
    };
}

function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export async function submitPostEdit(agent: Agent, target: PostEditTarget, input: PostEditInput): Promise<PostView> {
    if (editTimeRemaining(target.indexedAt) === 0) {
        throw new PostEditError('expired');
    }

    const record = buildEditedRecord(target.record, input);
    if (isSameRecord(record, target.record)) {
        throw new PostEditError('unchanged');
    }

    const {cid} = await agent.xrpc.post('com.atproto.repo.putRecord', {
        repo: target.did,
        collection: POST_COLLECTION,
        rkey: rkeyOf(target.uri),
        record,
        swapRecord: target.cid,
    }).catch((e: { error?: string }) => {
        if (e?.error === 'InvalidSwap') {
            throw new PostEditError('changed');
        }
        throw e;
    });
    submittedEdits.add(target.uri);

    for (const delay of CONFIRM_DELAYS_MS) {
        await sleep(delay);
        const res = await agent.xrpc.get('app.bsky.feed.getPosts', {uris: [target.uri]}).catch(() => undefined);
        const indexed = res?.posts?.[0];
        if (indexed?.cid === cid) {
            return indexed;
        }
    }

    throw new PostEditError('notConfirmed');
}

const FAILURE_KEYS: Record<PostEditFailure, string> = {
    changed: 'post_edit_error_changed',
    notReflected: 'post_edit_error_not_reflected',
    expired: 'post_edit_error_expired',
    accountTooNew: 'post_edit_error_account_too_new',
    unchanged: 'post_edit_error_unchanged',
    notConfirmed: 'post_edit_error_not_confirmed',
};

export function postEditErrorMessage(e: unknown): { key: string; values?: Record<string, unknown> } | undefined {
    if (!(e instanceof PostEditError)) {
        return undefined;
    }
    return {key: FAILURE_KEYS[e.reason], values: {days: e.days}};
}
