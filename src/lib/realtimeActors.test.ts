import { describe, expect, it, vi } from 'vitest';
import { getDbFollows } from '$lib/getActorsList';
import { getRealtimeActors, supportsRealtimeUpdates } from './realtimeActors';

vi.mock('$lib/getActorsList', () => ({ getDbFollows: vi.fn() }));

describe('realtime column actors', () => {
    const agent = { did: () => 'did:plc:viewer', resolveHandle: vi.fn(), getListActors: vi.fn() };

    it.each(['author', 'authorReplies', 'authorReposts'] as const)('watches only the selected actor for %s', async type => {
        expect(supportsRealtimeUpdates(type)).toBe(true);
        expect(await getRealtimeActors({ type, algorithm: 'did:plc:target' }, agent))
            .toEqual(['did:plc:target']);
    });

    it('resolves a handle to the DID emitted by the stream', async () => {
        agent.resolveHandle.mockResolvedValueOnce('did:plc:resolved');
        expect(await getRealtimeActors({ type: 'author', algorithm: 'example.test' }, agent))
            .toEqual(['did:plc:resolved']);
        expect(agent.resolveHandle).toHaveBeenCalledWith('example.test');
    });

    it('preserves following and list subscriptions', async () => {
        vi.mocked(getDbFollows).mockResolvedValueOnce(['did:plc:following']);
        agent.getListActors.mockResolvedValueOnce(['did:plc:member']);
        expect(await getRealtimeActors({ type: 'default' }, agent)).toEqual(['did:plc:following']);
        expect(await getRealtimeActors({ type: 'officialList', algorithm: 'at://list' }, agent))
            .toEqual(['did:plc:member']);
    });

    it('keeps unsupported column types disabled', () => {
        expect(supportsRealtimeUpdates('authorLike')).toBe(false);
        expect(supportsRealtimeUpdates('custom')).toBe(false);
    });
});
