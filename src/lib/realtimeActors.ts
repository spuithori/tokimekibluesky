import type { Agent } from '$lib/agent';
import type { currentAlgorithm } from '$lib/types/column';
import { getDbFollows } from '$lib/getActorsList';

export function supportsRealtimeUpdates(type: currentAlgorithm['type'] | undefined): boolean {
    return type !== undefined && ['default', 'officialList', 'author', 'authorReplies', 'authorReposts'].includes(type);
}

export async function getRealtimeActors(algorithm: currentAlgorithm, agent: Pick<Agent, 'did' | 'resolveHandle' | 'getListActors'>): Promise<string[]> {
    if (algorithm.type === 'default') return getDbFollows(agent);
    if (!supportsRealtimeUpdates(algorithm.type) || !algorithm.algorithm) return [];
    if (algorithm.type === 'officialList') return agent.getListActors(algorithm.algorithm);

    const actor = algorithm.algorithm;
    return [actor.startsWith('did:') ? actor : await agent.resolveHandle(actor)];
}
