<script lang="ts">
    import {onMount} from "svelte";
    import {fly} from "svelte/transition";
    import Radio from '@lucide/svelte/icons/radio';
    import RefreshCw from '@lucide/svelte/icons/refresh-cw';
    import type {Agent} from "$lib/agent";
    import {getColumnState} from "$lib/classes/columnState.svelte";
    import {registerColumnRefresh} from "$lib/components/column/columnRefreshRegistry";
    import {markShownNotificationsSeen, refreshColumn, type ColumnRefreshContext} from "$lib/components/column/refreshColumn";
    import {isNotificationColumnStale} from "$lib/components/notification/notificationPipeline";
    import LoadingSpinner from "$lib/components/ui/LoadingSpinner.svelte";
    import {agent, isRealtimeListenersModalOpen, pauseColumn, realtimeStatuses} from "$lib/stores";
    import type {Column} from "$lib/types/column";

    interface Props {
        column: Column | undefined;
        _agent?: Agent;
        unique?: symbol;
        isJunk?: boolean;
        isReloading?: boolean;
    }

    let {
        column,
        _agent = $agent,
        unique = $bindable(Symbol()),
        isJunk = false,
        isReloading = false,
    }: Props = $props();

    const columnState = getColumnState(isJunk);
    const deckColumnState = getColumnState(false);
    let running = $state<'auto' | 'manual' | null>(null);
    let currentRefresh: Promise<boolean> | null = null;

    const isRealtime = $derived(column?.settings?.autoRefresh === -1);
    const isBusy = $derived(isReloading || running !== null);
    const isSpinnerVisible = $derived((isReloading || running === 'manual') && column?.algorithm?.type !== 'chat' && column?.algorithm?.type !== 'chatList');
    const realtimeHost = $derived.by(() => {
        const service = _agent?.service();
        const host = service && URL.canParse(service) ? new URL(service).host : 'bsky.social';
        return host === 'bsky.social' ? 'Jetstream (us-east2)' : host;
    });

    export async function refresh(isAutoRefresh: boolean = false): Promise<boolean> {
        if ($pauseColumn || !_agent || !column || isRealtime) {
            return false;
        }

        const ctx: ColumnRefreshContext = {
            column,
            columnState,
            deckColumns: () => deckColumnState.columns,
            agent: _agent,
            isAutoRefresh,
            isJunk,
            generation: () => unique,
            remount: () => { unique = Symbol(); },
        };

        if (isBusy) {
            if (!isAutoRefresh && column.algorithm.type === 'notification') {
                await currentRefresh?.catch(() => false);
                await markShownNotificationsSeen(ctx);
            }
            return false;
        }

        running = isAutoRefresh ? 'auto' : 'manual';
        try {
            currentRefresh = Promise.resolve(refreshColumn(ctx));
            return await currentRefresh;
        } finally {
            running = null;
            currentRefresh = null;
        }
    }

    function requestRefresh(isAutoRefresh: boolean) {
        refresh(isAutoRefresh).catch((e) => console.error(e));
    }

    onMount(() => {
        const unregister = registerColumnRefresh({ column: () => column, refresh: requestRefresh });
        if (column?.algorithm?.type === 'notification' && isNotificationColumnStale(column)) {
            requestRefresh(true);
        }
        return unregister;
    });
</script>

{#if isRealtime}
  <button
          class="refresh-button refresh-button--realtime refresh-button--decks"
          aria-label="Realtime Connecting"
          onclick={() => {$isRealtimeListenersModalOpen = true}}
  >
    <Radio color={$realtimeStatuses.includes(realtimeHost) ? 'var(--primary-color)' : 'var(--border-color-1)'} />
  </button>
{:else if isJunk}
  <button
          class="refresh-button refresh-button--decks"
          class:is-refreshing={isBusy}
          aria-label="Refresh"
          onclick={() => requestRefresh(false)}
          disabled={isBusy}
  >
    <RefreshCw size={20} color="var(--primary-color)" strokeWidth="var(--icon-stroke-width, 2px)"></RefreshCw>
  </button>
{:else if isSpinnerVisible}
  <div class="refresher" transition:fly={{ duration: 300, y: -100}}>
    <LoadingSpinner padding={0} size={24}></LoadingSpinner>
  </div>
{/if}

<style lang="postcss">
  .refresher {
      position: absolute;
      width: 48px;
      height: 48px;
      display: grid;
      place-content: center;
      background-color: var(--bg-color-1);
      border-radius: var(--radius-round, 50%);
      box-shadow: 0 0 3px var(--box-shadow-color-1);
      left: 0;
      right: 0;
      margin: auto;
      top: 30px;
      z-index: 30;
      cursor: default;
      pointer-events: none;

      @media (max-width: 767px) {
        display: none;
      }
  }

  .refresh-button {
      order: -1;
  }
</style>
