import {
    BluelinesError,
    CONSENT_VERSION,
    createClient,
    type AllowIncoming,
    type AnyCall,
    type BluelinesClient,
    type BluelinesErrorCode,
    type CallEnd,
    type CallState,
    type ConnectionState,
    type HangupReason,
    type KnownStatus,
    type ParticipantState,
    type PresenceEntry,
    type PresenceView,
    type SelfState,
} from '@bluelines-stream/sdk';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { toast } from 'svelte-sonner';
import { t } from 'tokimeki-i18n';
import type { Agent } from '$lib/agent';
import { settingsStore } from '$lib/settings/settings.svelte';

export type CallMode = KnownStatus | 'offline';

export interface CallProfile {
    did: string;
    handle: string;
    displayName?: string;
    avatar?: string;
}

export type CallRelation = 'mutual' | 'follows' | 'none' | 'hidden';

interface Viewer {
    following?: string;
    followedBy?: string;
    muted?: boolean;
    mutedByList?: unknown;
    blocking?: string;
    blockedBy?: boolean;
    blockingByList?: unknown;
}

function relate(viewer: Viewer | undefined): CallRelation {
    if (!viewer) return 'none';
    if (viewer.muted || viewer.mutedByList || viewer.blocking || viewer.blockedBy || viewer.blockingByList) return 'hidden';
    if (viewer.following && viewer.followedBy) return 'mutual';
    return viewer.following || viewer.followedBy ? 'follows' : 'none';
}

export interface CallPerson {
    did: string;
    state: ParticipantState;
    reason?: HangupReason;
    stream: MediaStream | null;
    canReinvite: boolean;
}

const DIRECT_STATE: Record<CallState, ParticipantState> = {
    ringing: 'calling',
    connecting: 'connecting',
    connected: 'connected',
    reconnecting: 'reconnecting',
    ended: 'left',
};

const ERROR_KEYS: Partial<Record<BluelinesErrorCode, string>> = {
    mic_denied: 'call_error_mic_denied',
    mic_unavailable: 'call_error_mic_unavailable',
    webrtc_unsupported: 'call_error_unsupported',
    not_connected: 'call_error_not_connected',
    already_in_call: 'call_error_already_in_call',
    rate_limited: 'call_error_rate_limited',
    unauthorized: 'call_error_unauthorized',
    note_too_long: 'call_error_note_too_long',
};

const QUIET_EVENTS = new Set<BluelinesErrorCode>(['connection_lost', 'request_failed', 'internal', 'bad_message']);
const PROFILE_CHUNK = 25;
const WATCH_INTERVAL_MS = 15000;

function samePeople(a: CallPerson[], b: CallPerson[]) {
    return a.length === b.length && a.every((p, i) => {
        const q = b[i];
        return p.did === q.did && p.state === q.state && p.reason === q.reason && p.stream === q.stream && p.canReinvite === q.canReinvite;
    });
}

function endKey(end: CallEnd): string | null {
    if (end.error === 'time_limit') return 'call_end_time_limit';
    if (end.cancelled || end.by === 'local') return null;
    if (end.by === 'network') return 'call_end_lost';
    switch (end.reason) {
        case 'declined': return 'call_end_declined';
        case 'busy': return 'call_end_busy';
        case 'timeout': return 'call_end_timeout';
        case 'unavailable': return 'call_end_unavailable';
        default: return null;
    }
}

export class LiveCall {
    readonly id: string;
    readonly raw: AnyCall;
    readonly session: CallSession;
    readonly incoming: boolean;
    readonly from: string;
    state = $state<CallState>('ringing');
    muted = $state(false);
    connectedAt = $state<number | null>(null);
    endsAt = $state<number | null>(null);
    canAdd = $state(false);
    people = $state.raw<CallPerson[]>([]);
    speaking = $state.raw<string[]>([]);
    #offs: Array<() => void>;

    constructor(session: CallSession, raw: AnyCall) {
        this.id = raw.id;
        this.raw = raw;
        this.session = session;
        this.incoming = raw.direction === 'incoming';
        this.from = raw.kind === 'group' ? raw.from : raw.peer;
        this.#sync();
        const sync = () => this.#sync();
        const ended = (end: CallEnd) => this.#ended(end);
        this.#offs = raw.kind === 'group'
            ? [
                raw.on('state', sync),
                raw.on('participants', sync),
                raw.on('muted', sync),
                raw.on('endsAt', sync),
                raw.on('speaking', (dids) => { this.speaking = dids; }),
                raw.on('ended', ended),
            ]
            : [
                raw.on('state', sync),
                raw.on('remoteStream', sync),
                raw.on('muted', sync),
                raw.on('endsAt', sync),
                raw.on('ended', ended),
            ];
    }

    get ringingIn() {
        return this.incoming && this.state === 'ringing';
    }

    #sync() {
        const raw = this.raw;
        this.state = raw.state;
        this.muted = raw.muted;
        this.connectedAt = raw.connectedAt;
        this.endsAt = raw.endsAt;
        this.canAdd = this.session.client.activeCall === raw && this.session.client.canAddToCall();
        const people: CallPerson[] = raw.kind === 'group'
            ? raw.participants.map((p) => ({ did: p.did, state: p.state, reason: p.reason, stream: p.stream, canReinvite: raw.canReinvite(p.did) }))
            : [{ did: raw.peer, state: DIRECT_STATE[raw.state], reason: raw.end?.reason, stream: raw.remoteStream, canReinvite: false }];
        if (!samePeople(people, untrack(() => this.people))) this.people = people;
    }

    #ended(end: CallEnd) {
        const unanswered = untrack(() => this.ringingIn);
        for (const off of this.#offs) off();
        this.#sync();
        this.speaking = [];
        const key = unanswered ? null : endKey(end);
        if (key) toast(t(key));
    }

    toggleMute() {
        this.raw.setMuted(!this.raw.muted);
    }

    reinvite(did: string) {
        if (this.raw.kind === 'group') this.raw.reinvite(did);
    }
}

export class CallSession {
    readonly did: string;
    readonly agent: Agent;
    readonly client: BluelinesClient;
    connection = $state<ConnectionState>('idle');
    opening = $state(false);
    self = $state.raw<SelfState | null>(null);
    presence = $state.raw<PresenceEntry[]>([]);
    active = $state.raw<LiveCall | null>(null);
    waiting = $state.raw<LiveCall | null>(null);
    readonly peers = new SvelteMap<string, PresenceView>();
    readonly relations = new SvelteMap<string, CallRelation>();
    listed = $derived.by(() => {
        const filter = settingsStore.calls.list;
        return this.presence.filter((entry) => {
            const relation = this.relations.get(entry.did);
            if (!relation || relation === 'hidden') return false;
            return filter === 'all' || relation === 'mutual' || (filter !== 'mutuals' && relation === 'follows');
        });
    });
    sorting = $derived(this.presence.some((entry) => !this.relations.has(entry.did)));
    #asked = new Set<string>();
    #offs: Array<() => void>;
    #connecting: Promise<void> | null = null;
    #watched = new Map<string, number>();
    #lives = new WeakMap<AnyCall, LiveCall>();
    #lists = new Set<{ include: (entry: PresenceEntry) => boolean }>();

    constructor(agent: Agent) {
        this.did = agent.did();
        this.agent = agent;
        const client = createClient({
            did: this.did,
            pds: (path, init) => agent.fetchHandler(path, init),
            clientId: `${window.location.origin}/oauth-client-metadata.json`,
        });
        this.client = client;
        this.#offs = [
            client.on('connection', (value) => { this.connection = value; }),
            client.on('presence', (value) => this.#present(value)),
            client.on('self', (value) => { this.self = value; }),
            client.on('call', (value) => { this.active = this.#live(value); }),
            client.on('waiting', (value) => { this.waiting = this.#live(value); }),
            client.on('error', (error) => calls.fail(this, error, true)),
        ];
    }

    #live(raw: AnyCall | null): LiveCall | null {
        if (!raw) return null;
        let live = this.#lives.get(raw);
        if (!live) {
            live = new LiveCall(this, raw);
            this.#lives.set(raw, live);
            this.#want(raw.kind === 'group' ? raw.members : [raw.peer]);
        }
        return live;
    }

    connect(): Promise<void> {
        const connection = untrack(() => this.connection);
        if (connection !== 'idle' && connection !== 'closed') return this.#connecting ?? Promise.resolve();
        if (!this.#connecting) {
            this.opening = true;
            this.#connecting = this.client.connect()
                .then(() => {
                    this.self = this.client.self;
                    this.#present(this.client.presence);
                })
                .catch((error) => calls.fail(this, error))
                .finally(() => {
                    this.#connecting = null;
                    this.opening = false;
                });
        }
        return this.#connecting;
    }

    #present(value: PresenceEntry[]) {
        this.presence = value;
        this.#wantListed();
    }

    #wantListed() {
        if (!this.#lists.size) return;
        const lists = [...this.#lists];
        const dids = untrack(() => this.presence).filter((entry) => lists.some((list) => list.include(entry))).map((entry) => entry.did);
        this.#want(dids);
    }

    #want(dids: string[]) {
        const missing = dids.filter((did) => !this.#asked.has(did));
        if (!missing.length) return;
        for (const did of missing) this.#asked.add(did);
        for (let i = 0; i < missing.length; i += PROFILE_CHUNK) {
            const actors = missing.slice(i, i + PROFILE_CHUNK);
            this.agent.xrpc.get('app.bsky.actor.getProfiles', { actors }).then((res) => {
                for (const profile of res?.profiles ?? []) {
                    calls.profiles.set(profile.did, { did: profile.did, handle: profile.handle, displayName: profile.displayName, avatar: profile.avatar });
                    this.relations.set(profile.did, relate(profile.viewer));
                }
                for (const did of actors) if (!this.relations.has(did)) this.relations.set(did, 'none');
            }).catch(() => {
                for (const did of actors) {
                    this.#asked.delete(did);
                    if (!this.relations.has(did)) this.relations.set(did, 'none');
                }
            });
        }
    }

    list(include: (entry: PresenceEntry) => boolean = () => true): () => void {
        const item = { include };
        this.#lists.add(item);
        this.#wantListed();
        return () => {
            this.#lists.delete(item);
        };
    }

    dispose() {
        for (const off of this.#offs) off();
        this.#lists.clear();
        this.client.destroy();
    }

    get mode(): CallMode | null {
        const self = this.self;
        if (!self) return null;
        if (!self.visible) return 'offline';
        const state = self.status?.state;
        return state === 'callme' || state === 'busy' ? state : 'available';
    }

    get note(): string {
        return this.self?.status?.note ?? '';
    }

    of(did: string): PresenceEntry | undefined {
        const live = this.presence.find((entry) => entry.did === did);
        if (live) return live;
        const view = this.peers.get(did);
        if (!view) return undefined;
        if (!view.online) return { did, state: 'offline' };
        return { did, state: view.state === 'callme' || view.state === 'busy' ? view.state : 'available', note: view.note };
    }

    async watch(did: string) {
        if (did === this.did) return;
        await this.#connecting;
        if (this.presence.some((entry) => entry.did === did)) return;
        if (Date.now() - (this.#watched.get(did) ?? 0) < WATCH_INTERVAL_MS) return;
        this.#watched.set(did, Date.now());
        try {
            const [view] = await this.client.getPresence([did]);
            if (view) this.peers.set(did, view);
        } catch {
            this.#watched.delete(did);
        }
    }

    async setMode(mode: CallMode, note: string = this.note) {
        try {
            if (mode === 'offline') {
                await this.client.setVisible(false);
                return;
            }
            if (this.self && !this.self.visible) await this.client.setVisible(true);
            await this.client.setStatus({ state: mode, ...(note ? { note } : {}) });
        } catch (error) {
            calls.fail(this, error);
        }
    }

    async setAllowIncoming(value: AllowIncoming) {
        try {
            await this.client.setAllowIncoming(value);
        } catch (error) {
            if (error instanceof BluelinesError && error.code === 'request_failed') return;
            calls.fail(this, error);
        }
    }
}

class Calls {
    readonly sessions = new SvelteMap<string, CallSession>();
    readonly profiles = new SvelteMap<string, CallProfile>();
    #pending = new Set<string>();
    #resuming = new Map<string, Promise<CallSession | null>>();

    get lives(): LiveCall[] {
        const out: LiveCall[] = [];
        for (const session of this.sessions.values()) {
            if (session.active) out.push(session.active);
            if (session.waiting) out.push(session.waiting);
        }
        return out;
    }

    get busy(): boolean {
        return this.lives.some((live) => live.state !== 'ended');
    }

    #ensure(agent: Agent): CallSession {
        const did = agent.did();
        let session = untrack(() => this.sessions.get(did));
        if (!session) {
            session = new CallSession(agent);
            this.sessions.set(did, session);
        }
        return session;
    }

    #close(session: CallSession) {
        session.dispose();
        if (untrack(() => this.sessions.get(session.did)) === session) this.sessions.delete(session.did);
    }

    open(agent: Agent): CallSession | null {
        if (!untrack(() => settingsStore.calls.accounts.includes(agent.did()))) return null;
        const session = this.#ensure(agent);
        session.connect();
        return session;
    }

    sync(accounts: string[], agents: Map<string, Agent>) {
        untrack(() => {
            for (const [did, session] of [...this.sessions]) {
                if (this.#pending.has(did)) continue;
                const agent = agents.get(did);
                const stale = agent !== session.agent && !session.active && !session.waiting;
                if (!accounts.includes(did) || !agent || stale) this.#close(session);
            }
            for (const did of accounts) {
                const agent = agents.get(did);
                if (agent) this.open(agent);
            }
        });
    }

    resume(agent: Agent): Promise<CallSession | null> {
        const did = agent.did();
        if (settingsStore.calls.accounts.includes(did)) return Promise.resolve(this.open(agent));
        if (settingsStore.calls.stopped.includes(did)) return Promise.resolve(null);
        let task = this.#resuming.get(did);
        if (!task) {
            task = this.#start(agent, false).finally(() => this.#resuming.delete(did));
            this.#resuming.set(did, task);
        }
        return task;
    }

    async enable(agent: Agent): Promise<CallSession | null> {
        const session = await this.#start(agent, true);
        await session?.connect();
        return session;
    }

    async #start(agent: Agent, agree: boolean): Promise<CallSession | null> {
        const did = agent.did();
        this.#pending.add(did);
        const session = this.#ensure(agent);
        try {
            const consent = await session.client.getConsent();
            if (!consent.agreed) {
                if (!agree) return null;
                await session.client.giveConsent(CONSENT_VERSION);
            }
            const { accounts, stopped } = settingsStore.calls;
            const index = stopped.indexOf(did);
            if (index >= 0) stopped.splice(index, 1);
            if (!accounts.includes(did)) accounts.push(did);
            session.connect();
            return session;
        } catch (error) {
            if (agree) this.fail(null, error);
            return null;
        } finally {
            this.#pending.delete(did);
            if (!settingsStore.calls.accounts.includes(did)) this.#close(session);
        }
    }

    async disable(did: string) {
        const session = this.sessions.get(did);
        if (session) await session.client.clearStatus().catch(() => {});
        const accounts = settingsStore.calls.accounts;
        const index = accounts.indexOf(did);
        if (index >= 0) accounts.splice(index, 1);
        if (!settingsStore.calls.stopped.includes(did)) settingsStore.calls.stopped.push(did);
        if (session) this.#close(session);
    }

    fail(session: CallSession | null, error: unknown, fromEvent = false) {
        const code: BluelinesErrorCode = error instanceof BluelinesError ? error.code : 'internal';
        if (code === 'consent_required' && session) {
            const accounts = settingsStore.calls.accounts;
            const index = accounts.indexOf(session.did);
            if (index >= 0) accounts.splice(index, 1);
            this.#close(session);
            toast(t('call_error_consent_required'), { id: 'call-consent_required' });
            return;
        }
        if (fromEvent && QUIET_EVENTS.has(code)) return;
        if (!(error instanceof BluelinesError)) console.error(error);
        toast.error(t(ERROR_KEYS[code] ?? 'call_error_generic'), { id: `call-${code}` });
    }

    nameOf(did: string): string {
        const profile = this.profiles.get(did);
        return profile?.displayName || profile?.handle || '';
    }

    async call(agent: Agent, dids: string[]) {
        const session = this.sessions.get(agent.did());
        if (!session || !dids.length) return;
        if (this.busy) {
            toast.error(t('call_error_already_in_call'), { id: 'call-already_in_call' });
            return;
        }
        try {
            await session.connect();
            await session.client.call(dids);
        } catch (error) {
            this.fail(session, error);
        }
    }

    async answer(live: LiveCall) {
        for (const other of this.lives) {
            if (other.session !== live.session && !other.ringingIn) other.raw.hangup();
        }
        try {
            await live.raw.answer();
        } catch (error) {
            this.fail(live.session, error);
        }
    }

    async add(live: LiveCall, did: string) {
        try {
            await live.session.client.addToCall(did);
        } catch (error) {
            this.fail(live.session, error);
        }
    }
}

export const calls = new Calls();
