import { getPdsEndpoint, resolveDidDocument } from '$lib/oauth/resolver';
import { CALL_DEVICE } from './constants';

async function usesCalls(did: string): Promise<boolean> {
    try {
        const pds = getPdsEndpoint(await resolveDidDocument(did));
        const res = await fetch(`${pds}/xrpc/com.atproto.repo.describeRepo?repo=${encodeURIComponent(did)}`);
        if (!res.ok) return false;
        const repo = await res.json();
        return Array.isArray(repo?.collections) && repo.collections.includes(CALL_DEVICE);
    } catch {
        return false;
    }
}

export async function allUseCalls(dids: string[]): Promise<boolean> {
    return (await Promise.all(dids.map(usesCalls))).every(Boolean);
}
