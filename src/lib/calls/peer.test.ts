import { afterEach, describe, expect, it, vi } from 'vitest';
import { allUseCalls } from './peer';
import { CALL_DEVICE } from './constants';

vi.mock('$lib/oauth/resolver', () => ({
    resolveDidDocument: vi.fn(async (did: string) => ({ id: did })),
    getPdsEndpoint: vi.fn(() => 'https://pds.test'),
}));

function stubRepos(repos: Record<string, string[] | 'error'>) {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
        const did = new URL(input).searchParams.get('repo') ?? '';
        const collections = repos[did];
        if (!collections || collections === 'error') return new Response('', { status: 400 });
        return new Response(JSON.stringify({ collections }), { status: 200 });
    }));
}

describe('allUseCalls', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is true only when every member has a device record', async () => {
        stubRepos({ 'did:plc:a': [CALL_DEVICE], 'did:plc:b': ['app.bsky.actor.profile', CALL_DEVICE], 'did:plc:c': ['app.bsky.actor.profile'] });

        expect(await allUseCalls(['did:plc:a', 'did:plc:b'])).toBe(true);
        expect(await allUseCalls(['did:plc:a', 'did:plc:c'])).toBe(false);
    });

    it('is false when a repository cannot be read', async () => {
        stubRepos({ 'did:plc:a': [CALL_DEVICE], 'did:plc:b': 'error' });

        expect(await allUseCalls(['did:plc:a', 'did:plc:b'])).toBe(false);
    });
});
