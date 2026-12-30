import { expect, it, vi } from 'vitest';
import { registerColumnRefresh, runAutoRefreshes } from './columnRefreshRegistry';

it('refreshes every due column on the same tick, and none that is off, realtime or removed', () => {
    const add = (autoRefresh: number) => {
        const refresh = vi.fn();
        return { refresh, remove: registerColumnRefresh({ column: () => ({ settings: { autoRefresh } }) as any, refresh }) };
    };
    const due = [add(30), add(30), add(10)];
    const idle = [add(0), add(-1), add(60), add(30)];
    idle[3].remove();

    runAutoRefreshes(30);

    expect(due.map(c => c.refresh.mock.calls)).toEqual([[[true]], [[true]], [[true]]]);
    expect(idle.map(c => c.refresh.mock.calls.length)).toEqual([0, 0, 0, 0]);
    [...due, ...idle].forEach(c => c.remove());
});
