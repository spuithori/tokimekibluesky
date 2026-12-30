import type { Column } from '$lib/types/column';

export interface RefreshableColumn {
    column: () => Column | undefined;
    refresh: (isAutoRefresh: boolean) => void;
}

const entries = new Set<RefreshableColumn>();

export function registerColumnRefresh(entry: RefreshableColumn): () => void {
    entries.add(entry);
    return () => {
        entries.delete(entry);
    };
}

export function refreshableColumns(): RefreshableColumn[] {
    return [...entries];
}

export function refreshAllColumns(): void {
    for (const entry of refreshableColumns()) {
        entry.refresh(false);
    }
}

export function runAutoRefreshes(elapsedSeconds: number): void {
    for (const entry of entries) {
        const interval = Number(entry.column()?.settings?.autoRefresh);
        if (interval > 0 && elapsedSeconds % interval === 0) {
            entry.refresh(true);
        }
    }
}
