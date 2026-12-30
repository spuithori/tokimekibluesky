import { refreshableColumns } from '$lib/components/column/columnRefreshRegistry';
import type { Column } from '$lib/types/column';
import { getMochottUnreadCount, mochottTypesFor } from './mochottNotifications';
import { nextRequestSeq, setSourceUnreadCount, type NotificationSource } from './notificationLedger';
import { isNotificationColumnStale, notificationSources, syncNotificationBadges } from './notificationPipeline';

export const NOTIFICATION_POLL_INTERVAL_MS = 30_000;
const TICK_TOLERANCE_MS = 500;

export function isPollDue(lastPolledAt: number, now: number): boolean {
    const elapsed = now - lastPolledAt;
    return elapsed < 0 || elapsed >= NOTIFICATION_POLL_INTERVAL_MS - TICK_TOLERANCE_MS;
}

interface CountTarget {
    priorities: Set<boolean>;
    mochottTypes: Set<string>;
}

interface PollOptions {
    columns: Column[];
    agentFor: (did: string) => any;
    did?: string;
    source?: NotificationSource;
}

function addTarget(targets: Map<string, CountTarget>, column: Column | undefined, only?: NotificationSource): void {
    if (column?.algorithm?.type !== 'notification') {
        return;
    }
    let target = targets.get(column.did);
    if (!target) {
        target = { priorities: new Set(), mochottTypes: new Set() };
        targets.set(column.did, target);
    }
    for (const source of notificationSources(column)) {
        if (only && source !== only) {
            continue;
        }
        if (source === 'bluesky') {
            target.priorities.add(column.settings?.notificationPriority === true);
        } else {
            for (const type of mochottTypesFor(Array.isArray(column.filter) ? column.filter : [])) {
                target.mochottTypes.add(type);
            }
        }
    }
}

function refreshStaleColumns(did: string): void {
    for (const entry of refreshableColumns()) {
        const column = entry.column();
        if (column?.algorithm?.type === 'notification' && column.did === did && isNotificationColumnStale(column)) {
            entry.refresh(true);
        }
    }
}

export async function pollNotificationCounts({ columns, agentFor, did: onlyDid, source: onlySource }: PollOptions): Promise<void> {
    const targets = new Map<string, CountTarget>();
    for (const column of columns) {
        addTarget(targets, column, onlySource);
    }
    for (const entry of refreshableColumns()) {
        addTarget(targets, entry.column(), onlySource);
    }

    const requests: Promise<void>[] = [];

    for (const [did, target] of targets) {
        const agent = onlyDid && did !== onlyDid ? undefined : agentFor(did);
        if (!agent) {
            continue;
        }

        const track = async (source: NotificationSource, priority: boolean, request: () => Promise<number>) => {
            const seq = nextRequestSeq();
            try {
                if (setSourceUnreadCount(did, source, priority, await request(), seq)) {
                    syncNotificationBadges(columns, did);
                    refreshStaleColumns(did);
                }
            } catch (e) {
                console.error(e);
            }
        };

        for (const priority of target.priorities) {
            requests.push(track('bluesky', priority, () => agent.getNotificationCount(priority)));
        }
        if (target.mochottTypes.size) {
            requests.push(track('mochott', false, () => getMochottUnreadCount(agent, [...target.mochottTypes])));
        }
    }

    await Promise.all(requests);
}
