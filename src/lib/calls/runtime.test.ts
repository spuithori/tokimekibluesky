import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agent } from '$lib/agent';
import { settingsStore } from '$lib/settings/settings.svelte';
import { resetSettings } from '$lib/test-fixtures/settingsTestUtils';

type Listener = (value: unknown) => void;

interface FakeClient {
    agreed: boolean;
    listeners: Map<string, Set<Listener>>;
    self: unknown;
    presence: Array<{ did: string; state: string }>;
    activeCall: null;
    on: (event: string, listener: Listener) => () => void;
    emit: (event: string, value: unknown) => void;
    connect: ReturnType<typeof vi.fn>;
    call: ReturnType<typeof vi.fn>;
    finishConnect: () => void;
    destroy: ReturnType<typeof vi.fn>;
    getConsent: ReturnType<typeof vi.fn>;
    giveConsent: ReturnType<typeof vi.fn>;
    clearStatus: ReturnType<typeof vi.fn>;
    setAllowIncoming: ReturnType<typeof vi.fn>;
    canAddToCall: () => boolean;
}

const sdk = vi.hoisted(() => ({
    clients: new Map<string, FakeClient>(),
    agreed: new Set<string>(),
    failing: new Set<string>(),
    held: new Set<string>(),
}));

vi.mock('@bluelines-stream/sdk', () => {
    class BluelinesError extends Error {
        code: string;
        constructor(code: string) {
            super(code);
            this.code = code;
        }
    }

    function createClient({ did }: { did: string }): FakeClient {
        const listeners = new Map<string, Set<Listener>>();
        const client: FakeClient = {
            agreed: sdk.agreed.has(did),
            listeners,
            self: null,
            presence: [],
            activeCall: null,
            on(event, listener) {
                if (!listeners.has(event)) listeners.set(event, new Set());
                listeners.get(event)!.add(listener);
                return () => listeners.get(event)!.delete(listener);
            },
            emit(event, value) {
                for (const listener of listeners.get(event) ?? []) listener(value);
            },
            finishConnect: () => {},
            connect: vi.fn(async () => {
                if (sdk.held.has(did)) await new Promise<void>((resolve) => { client.finishConnect = resolve; });
                client.emit('connection', 'connected');
            }),
            call: vi.fn(async () => ({})),
            destroy: vi.fn(),
            getConsent: vi.fn(async () => {
                if (sdk.failing.has(did)) throw new Error('offline');
                return { version: 1, agreed: client.agreed };
            }),
            giveConsent: vi.fn(async () => {
                client.agreed = true;
            }),
            clearStatus: vi.fn(async () => {}),
            setAllowIncoming: vi.fn(async () => {}),
            canAddToCall: () => false,
        };
        sdk.clients.set(did, client);
        return client;
    }

    return { BluelinesError, CONSENT_VERSION: 1, createClient };
});

vi.mock('svelte-sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const { calls } = await import('./runtime.svelte');
const { BluelinesError } = await import('@bluelines-stream/sdk');
const { toast } = await import('svelte-sonner');

const ME = 'did:plc:me';
const SUB = 'did:plc:sub';

function makeAgent(did: string, viewers: Record<string, object | null> = {}) {
    const getProfiles = vi.fn(async (_nsid: string, params: { actors: string[] }) => ({
        profiles: params.actors
            .filter((actor) => viewers[actor] !== null)
            .map((actor) => ({ did: actor, handle: `${actor.slice(-3)}.test`, viewer: viewers[actor] })),
    }));
    const agent = { did: () => did, handle: () => `${did.slice(-3)}.test`, fetchHandler: vi.fn(), xrpc: { get: getProfiles } } as unknown as Agent;
    return { agent, getProfiles };
}

function agentsOf(...agents: Agent[]) {
    return new Map(agents.map((agent) => [agent.did(), agent]));
}

describe('calls runtime', () => {
    beforeEach(() => {
        calls.sync([], new Map());
        resetSettings();
        sdk.clients.clear();
        sdk.agreed.clear();
        sdk.failing.clear();
        sdk.held.clear();
        vi.mocked(toast.error).mockClear();
    });

    describe('resume', () => {
        it('connects without sending consent again when the server already has it', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);

            const session = await calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            expect(session).not.toBeNull();
            expect(client.getConsent).toHaveBeenCalledTimes(1);
            expect(client.giveConsent).not.toHaveBeenCalled();
            expect(client.connect).toHaveBeenCalledTimes(1);
            expect(settingsStore.calls.accounts).toEqual([ME]);
        });

        it('does not wait for the connection before answering', async () => {
            sdk.agreed.add(ME);
            sdk.held.add(ME);
            const { agent } = makeAgent(ME);

            const session = (await calls.resume(agent))!;
            const client = sdk.clients.get(ME)!;

            expect(settingsStore.calls.accounts).toEqual([ME]);
            expect(session.opening).toBe(true);
            expect(session.connection).toBe('idle');

            client.finishConnect();
            await session.connect();

            expect(session.opening).toBe(false);
            expect(session.connection).toBe('connected');
        });

        it('leaves nothing behind when the server has no consent', async () => {
            const { agent } = makeAgent(ME);

            const session = await calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            expect(session).toBeNull();
            expect(client.connect).not.toHaveBeenCalled();
            expect(client.destroy).toHaveBeenCalledTimes(1);
            expect(settingsStore.calls.accounts).toEqual([]);
            expect(calls.sessions.has(ME)).toBe(false);
        });

        it('does not ask the server for an account the person stopped', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);
            await calls.resume(agent);
            await calls.disable(ME);
            sdk.clients.clear();

            const session = await calls.resume(agent);

            expect(session).toBeNull();
            expect(sdk.clients.size).toBe(0);
            expect(settingsStore.calls.accounts).toEqual([]);
        });

        it('asks the server once when two callers resume at the same time', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);

            const [a, b] = await Promise.all([calls.resume(agent), calls.resume(agent)]);

            expect(a).toBe(b);
            expect(sdk.clients.get(ME)!.getConsent).toHaveBeenCalledTimes(1);
        });

        it('treats a failed check as not agreed and stays quiet', async () => {
            sdk.agreed.add(ME);
            sdk.failing.add(ME);
            const { agent } = makeAgent(ME);

            expect(await calls.resume(agent)).toBeNull();
            expect(toast.error).not.toHaveBeenCalled();
            expect(settingsStore.calls.accounts).toEqual([]);
            expect(calls.sessions.has(ME)).toBe(false);
        });
    });

    describe('enable and disable', () => {
        it('sends consent, clears the stopped mark and connects', async () => {
            const { agent } = makeAgent(ME);
            settingsStore.calls.stopped.push(ME);

            const session = await calls.enable(agent);
            const client = sdk.clients.get(ME)!;

            expect(session).not.toBeNull();
            expect(client.giveConsent).toHaveBeenCalledTimes(1);
            expect(settingsStore.calls.accounts).toEqual([ME]);
            expect(settingsStore.calls.stopped).toEqual([]);
        });

        it('disable closes the connection and marks the account as stopped', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);
            await calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            await calls.disable(ME);

            expect(client.clearStatus).toHaveBeenCalledTimes(1);
            expect(client.destroy).toHaveBeenCalledTimes(1);
            expect(settingsStore.calls.accounts).toEqual([]);
            expect(settingsStore.calls.stopped).toEqual([ME]);
            expect(calls.sessions.has(ME)).toBe(false);
        });

        it('drops the account when the server says consent is required', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);
            await calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            client.emit('error', new BluelinesError('consent_required' as never));

            expect(settingsStore.calls.accounts).toEqual([]);
            expect(client.destroy).toHaveBeenCalledTimes(1);
            expect(calls.sessions.has(ME)).toBe(false);
        });
    });

    describe('call', () => {
        it('places the call only after the connection is up', async () => {
            sdk.agreed.add(ME);
            sdk.held.add(ME);
            const { agent } = makeAgent(ME);
            await calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            const placing = calls.call(agent, ['did:plc:aaa']);
            await Promise.resolve();
            expect(client.call).not.toHaveBeenCalled();

            client.finishConnect();
            await placing;

            expect(client.call).toHaveBeenCalledWith(['did:plc:aaa']);
        });
    });

    describe('setAllowIncoming', () => {
        it('stays quiet when only the public copy of the setting could not be written', async () => {
            sdk.agreed.add(ME);
            const session = (await calls.resume(makeAgent(ME).agent))!;
            const client = sdk.clients.get(ME)!;

            client.setAllowIncoming.mockRejectedValueOnce(new BluelinesError('request_failed'));
            await session.setAllowIncoming('mutuals');
            expect(toast.error).not.toHaveBeenCalled();

            client.setAllowIncoming.mockRejectedValueOnce(new BluelinesError('not_connected'));
            await session.setAllowIncoming('mutuals');
            expect(toast.error).toHaveBeenCalledTimes(1);
        });
    });

    describe('sync', () => {
        it('opens every enabled account that is signed in and closes the rest', async () => {
            const me = makeAgent(ME).agent;
            const sub = makeAgent(SUB).agent;
            settingsStore.calls.accounts.push(ME, SUB);

            calls.sync([ME, SUB], agentsOf(me, sub));
            expect([...calls.sessions.keys()]).toEqual([ME, SUB]);

            const subClient = sdk.clients.get(SUB)!;
            calls.sync([ME, SUB], agentsOf(me));

            expect([...calls.sessions.keys()]).toEqual([ME]);
            expect(subClient.destroy).toHaveBeenCalledTimes(1);
        });

        it('keeps a session that is still checking consent', async () => {
            sdk.agreed.add(ME);
            const { agent } = makeAgent(ME);
            const pending = calls.resume(agent);
            const client = sdk.clients.get(ME)!;

            calls.sync([], agentsOf(agent));
            expect(client.destroy).not.toHaveBeenCalled();

            expect(await pending).not.toBeNull();
        });
    });

    describe('list', () => {
        it('fetches profiles for listed people only while a list is shown', async () => {
            sdk.agreed.add(ME);
            const { agent, getProfiles } = makeAgent(ME);
            const session = (await calls.resume(agent))!;
            const client = sdk.clients.get(ME)!;

            client.emit('presence', [{ did: 'did:plc:aaa', state: 'available' }]);
            expect(getProfiles).not.toHaveBeenCalled();

            const release = session.list((entry) => entry.state !== 'offline');
            expect(getProfiles).toHaveBeenCalledTimes(1);

            client.emit('presence', [
                { did: 'did:plc:aaa', state: 'available' },
                { did: 'did:plc:bbb', state: 'callme' },
                { did: 'did:plc:ccc', state: 'offline' },
            ]);
            expect(getProfiles).toHaveBeenCalledTimes(2);
            expect(getProfiles.mock.calls[1][1]).toEqual({ actors: ['did:plc:bbb'] });

            release();
            client.emit('presence', [{ did: 'did:plc:ddd', state: 'available' }]);
            expect(getProfiles).toHaveBeenCalledTimes(2);
        });
    });

    describe('listed', () => {
        const FOLLOWING = { following: 'at://me/app.bsky.graph.follow/1' };
        const FOLLOWED = { followedBy: 'at://them/app.bsky.graph.follow/1' };
        const MUTUAL = { ...FOLLOWING, ...FOLLOWED };
        const ROSTER = ['mutual', 'following', 'followed', 'stranger', 'muted', 'blocked', 'gone'].map((name) => ({ did: `did:plc:${name}`, state: 'available' }));
        const VIEWERS = {
            'did:plc:mutual': MUTUAL,
            'did:plc:following': FOLLOWING,
            'did:plc:followed': FOLLOWED,
            'did:plc:stranger': {},
            'did:plc:muted': { ...MUTUAL, muted: true },
            'did:plc:blocked': { ...MUTUAL, blockedBy: true },
            'did:plc:gone': null,
        };
        const names = (session: { listed: Array<{ did: string }> }) => session.listed.map((entry) => entry.did.slice(8));

        async function listing(did: string, viewers: Record<string, object | null>) {
            sdk.agreed.add(did);
            const made = makeAgent(did, viewers);
            const session = (await calls.resume(made.agent))!;
            sdk.clients.get(did)!.emit('presence', ROSTER);
            return { session, ...made };
        }

        it('narrows the roster by the chosen relationship and always leaves out muted and blocked people', async () => {
            const { session } = await listing(ME, VIEWERS);
            session.list();
            await vi.waitFor(() => expect(session.sorting).toBe(false));

            expect(names(session)).toEqual(['mutual', 'following', 'followed']);

            settingsStore.calls.list = 'mutuals';
            expect(names(session)).toEqual(['mutual']);

            settingsStore.calls.list = 'all';
            expect(names(session)).toEqual(['mutual', 'following', 'followed', 'stranger', 'gone']);
        });

        it('shows nobody until the relationships are known, even when everyone is allowed', async () => {
            settingsStore.calls.list = 'all';
            const { session } = await listing(ME, VIEWERS);
            session.list();

            expect(session.sorting).toBe(true);
            expect(names(session)).toEqual([]);

            await vi.waitFor(() => expect(session.sorting).toBe(false));
            expect(names(session)).toHaveLength(5);
        });

        it('falls back to treating people as strangers when the profiles cannot be fetched, and asks again later', async () => {
            const { session, getProfiles } = await listing(ME, VIEWERS);
            getProfiles.mockRejectedValueOnce(new Error('offline'));
            session.list();
            await vi.waitFor(() => expect(session.sorting).toBe(false));

            expect(names(session)).toEqual([]);

            sdk.clients.get(ME)!.emit('presence', ROSTER);
            await vi.waitFor(() => expect(names(session)).toEqual(['mutual', 'following', 'followed']));
        });

        it('keeps each account\'s own relationship to the same person', async () => {
            const main = await listing(ME, VIEWERS);
            const sub = await listing(SUB, { 'did:plc:stranger': MUTUAL });
            main.session.list();
            sub.session.list();
            await vi.waitFor(() => expect(main.session.sorting || sub.session.sorting).toBe(false));

            expect(names(main.session)).toEqual(['mutual', 'following', 'followed']);
            expect(names(sub.session)).toEqual(['stranger']);
        });
    });
});
