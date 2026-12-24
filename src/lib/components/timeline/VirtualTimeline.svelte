<script lang="ts">
  import type {Column} from "$lib/types/column";
  import {onDestroy} from "svelte";
  import {_} from "tokimeki-i18n";
  import {beforeNavigate} from '$app/navigation';
  import {page} from '$app/stores';
  import {settings, theme} from '$lib/stores';
  import TimelineItem from "../../../routes/(app)/TimelineItem.svelte";
  import MoreDivider from "$lib/components/post/MoreDivider.svelte";
  import VirtualList from "$lib/components/virtual/VirtualList.svelte";
  import type {ScrollState} from "$lib/components/virtual/types";
  import {resolveScrollContainer} from "$lib/components/virtual/scroll-helpers";
  import {junkScrollRoot} from "$lib/components/virtual/junkScrollRoot.svelte";
  import {isReasonPin} from "$lib/atproto-guards";
  import LoadingSpinner from "$lib/components/ui/LoadingSpinner.svelte";
  import Annoyed from '@lucide/svelte/icons/annoyed';
  import {getColumnState} from "$lib/classes/columnState.svelte";
  import {makeFeedKeys, getFeedKey} from "$lib/components/timeline/feedKeys";
  import {soloFeedKey} from "$lib/merge/mergeSolo";
  import {getTimelineItemHeightEstimate, reportTimelineItemHeight} from "$lib/components/timeline/timelineHeightEstimate";
  import FeedLoadError from "$lib/components/timeline/FeedLoadError.svelte";
  import {isHomePlusColumn} from "$lib/homeplus/lifecycle";

  let {
    column,
    _agent,
    isJunk = false,
    unique,
    handleLoadMore,
    handleDividerClick,
    handleDividerUp,
    onScrollStateSave,
    onScrollStateClear,
  }: {
    column: Column;
    _agent: any;
    isJunk?: boolean;
    unique: any;
    handleLoadMore: any;
    handleDividerClick: any;
    handleDividerUp: any;
    onScrollStateSave?: (state: ScrollState) => void;
    onScrollStateClear?: () => void;
  } = $props();

  const columnState = getColumnState(isJunk);
  let parent = $state<HTMLElement | undefined>();
  let virtualList: ReturnType<typeof VirtualList> | undefined = $state();

  let initialScrollState = $state<ScrollState | null>(
    column.data?.scrollState ?? null
  );
  const cachedHeights = column.data?._heightCache;
  if (initialScrollState && (!initialScrollState.heights || initialScrollState.heights.length === 0) && cachedHeights && cachedHeights.length > 0) {
    initialScrollState = { ...initialScrollState, heights: cachedHeights, heightsWidth: column.data?._heightCacheWidth };
  }
  if (column.data?.scrollState) onScrollStateClear?.();

  const FRUITLESS_LOAD_LIMIT = 25;
  const EMPTY_PAGE_COST = 5;

  let isLoading = $state(false);
  let isComplete = $state(false);
  let retryCount = $state(0);
  let isRetryLimit = $derived(retryCount >= FRUITLESS_LOAD_LIMIT);
  let filledHeight = 0;
  let lastUnique = $state(unique);

  let isSingleColumnMode = $derived($settings.design?.layout !== 'decks');
  let isPaused = $derived(isSingleColumnMode && !isJunk && $page.url.pathname !== '/');
  let topMargin = $derived.by(() => {
    if (!isSingleColumnMode && !isJunk) return 0;
    $theme;
    return readHeadingHeight(parent);
  });
  let refreshToTop = $derived(!!column.settings?.refreshToTop);

  let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;

  function saveScrollStateThrottled() {
    if (scrollSaveTimer) return;
    scrollSaveTimer = setTimeout(() => {
      scrollSaveTimer = null;
      if (virtualList) {
        const state = virtualList.getScrollStateLightweight();
        if (state) {
          onScrollStateSave?.(state);
        }
      }
    }, 300);
  }

  $effect(() => {
    if (unique !== lastUnique) {
      isComplete = false;
      retryCount = 0;
      initialScrollState = null;
      lastUnique = unique;
      onScrollStateClear?.();
      queueMicrotask(() => {
        if (rawFeed.length === 0 && !isLoading && !isComplete) {
          triggerLoad();
        }
      });
    }
  });

  function readHeadingHeight(el: HTMLElement | undefined): number {
    const height = el ? Number.parseFloat(getComputedStyle(el).getPropertyValue('--deck-heading-height')) : Number.NaN;
    return Number.isFinite(height) ? height : 52;
  }

  let scrollContainer = $derived.by(() => {
    if (isJunk) {
      junkScrollRoot.version;
    }
    return resolveScrollContainer(parent, isSingleColumnMode, isJunk, column.scrollElement)
      ?? parent?.closest('.deck-column-content') as HTMLElement | null;
  });

  const rawFeed = $derived(columnState.getFeed(column.id));
  const loadError = $derived(columnState.getFeedError(column.id));
  const mergeSolo = $derived(column.algorithm?.type === 'merge' ? (column.data?.mergeSolo ?? null) : null);
  const soloExtraFeed = $derived(mergeSolo ? columnState.getFeed(soloFeedKey(column.id)) : []);
  const displayFeed = $derived(mergeSolo
    ? [...rawFeed.filter(item => item?.__sourceId === mergeSolo), ...soloExtraFeed]
    : rawFeed);
  const feedKeys = $derived(makeFeedKeys(displayFeed));

  function getKey(data: any, index: number): string {
    return feedKeys[index] ?? getFeedKey(data, index);
  }

  let pendingForce = false;

  let itemsBeforeLoad = 0;

  function forgiveProgress() {
    if (displayFeed.length < itemsBeforeLoad) {
      filledHeight = 0;
    }
    const height = virtualList?.getTreeDiagnostics().total ?? 0;
    if (height > filledHeight) {
      retryCount = 0;
      filledHeight = height;
    }
  }

  async function triggerLoad() {
    if (isLoading || isComplete || loadError) {
      return;
    }

    forgiveProgress();
    if (isRetryLimit) {
      return;
    }

    isLoading = true;
    itemsBeforeLoad = displayFeed.length;

    try {
      await handleLoadMore(loaded, complete);
    } catch (e) {
      console.error('Load error:', e);
    } finally {
      isLoading = false;
      if (pendingForce) {
        pendingForce = false;
        triggerLoad();
      }
    }
  }

  function loaded() {
    if (displayFeed.length > itemsBeforeLoad) {
      retryCount += 1;
      return;
    }
    retryCount += EMPTY_PAGE_COST;
    scheduleLoadCheck();
  }

  function complete() {
    isComplete = true;
  }

  function handleResetLimit() {
    retryCount = 0;
    triggerLoad();
  }

  function handleRetry() {
    columnState.clearFeedError(column.id);
    retryCount = 0;
    triggerLoad();
  }

  function handleVirtualScroll() {
    saveScrollStateThrottled();
    checkLoadMore();
  }

  let loadCheckFrame = 0;

  function scheduleLoadCheck() {
    if (loadCheckFrame) return;
    loadCheckFrame = requestAnimationFrame(() => {
      loadCheckFrame = 0;
      checkLoadMore();
    });
  }

  function checkLoadMore() {
    if (!virtualList || isLoading || isComplete) return;
    if (virtualList.getScrollInfo().distanceFromBottom < 500) triggerLoad();
  }

  $effect(() => {
    const feedLength = rawFeed.length;
    if (feedLength === 0 && scrollContainer && !isLoading && !isComplete) {
      triggerLoad();
    }
  });

  beforeNavigate(() => {
    if (scrollSaveTimer) {
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = null;
    }
    if (virtualList) {
      const state = virtualList.getScrollStateLightweight();
      if (state && state.visualY !== undefined) {
        onScrollStateSave?.(state);
      }
    }
  });

  onDestroy(() => {
    if (loadCheckFrame) {
      cancelAnimationFrame(loadCheckFrame);
      loadCheckFrame = 0;
    }

    if (scrollSaveTimer) {
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = null;
    }

    if (virtualList) {
      if (column.data) {
        const snapshot = virtualList.getHeightSnapshot();
        column.data._heightCache = snapshot.entries;
        column.data._heightCacheWidth = snapshot.width;
      }

      if (!column.data?.scrollState) {
        const state = virtualList.getScrollStateLightweight();
        if (state) {
          onScrollStateSave?.(state);
        }
      }
    }
  });

  export function getScrollState(): ScrollState | null {
    return virtualList?.getScrollState() ?? null;
  }

  export function restoreScrollState(state: ScrollState): void {
    virtualList?.restoreScrollState(state);
  }

  export function scrollToIndex(index: number, options?: { align?: 'start' | 'center' | 'end'; offset?: number }): void {
    virtualList?.scrollToIndex(index, options);
  }

  export function scrollToIndexAt(index: number, clientY: number): void {
    if (!virtualList) return;
    const container = scrollContainer;
    if (!container) {
      virtualList.scrollToIndex(index, { align: 'start', offset: 0 });
      return;
    }
    const isWin = container === document.documentElement || container === document.body;
    const containerTop = isWin ? 0 : container.getBoundingClientRect().top + (container.clientTop || 0);
    const viewportH = isWin ? window.innerHeight : container.clientHeight;
    const y = Math.max(topMargin, Math.min(clientY - containerTop, viewportH - 56));
    virtualList.scrollToIndex(index, { align: 'start', offset: topMargin - y });
  }

  export function forceLoad(): void {
    if (isComplete) return;
    retryCount = 0;
    if (isLoading) {
      pendingForce = true;
      return;
    }
    triggerLoad();
  }

</script>

<div class="timeline timeline--default virtual-timeline" bind:this={parent}>
  <VirtualList
    items={displayFeed}
    {getKey}
    {scrollContainer}
    {topMargin}
    {initialScrollState}
    {refreshToTop}
    paused={isPaused}
    bufferPx={1000}
    onScroll={handleVirtualScroll}
    estimatedItemHeight={getTimelineItemHeightEstimate()}
    onMeasuredAverage={reportTimelineItemHeight}
    onRangeChange={scheduleLoadCheck}
    bind:this={virtualList}
  >
    {#snippet children(item, index)}
      {#if item?.post?.author?.did}
        <svelte:boundary>
          <TimelineItem
            data={item}
            {index}
            {column}
            {_agent}
            feed={displayFeed}
            isReplyExpanded={(column.algorithm.type === 'author' || column.algorithm.type === 'authorReplies') && !item.isRootHide}
            isPinned={isReasonPin(item?.reason)}
          ></TimelineItem>

          {#snippet failed(error, reset)}
            <p style="padding: 16px;">post load error!!</p>
          {/snippet}
        </svelte:boundary>
      {/if}

      {#if item?.isDivider && !mergeSolo}
        <MoreDivider
          onDividerClick={(pos) => {handleDividerClick(index, item.memoryCursor, pos)}}
          onDividerUp={(dividerEl) => {handleDividerUp(index, item.memoryCursor, dividerEl)}}
        ></MoreDivider>
      {/if}
    {/snippet}
  </VirtualList>

  {#if loadError}
    <FeedLoadError
      error={loadError}
      feedUri={column.algorithm?.type === 'custom' ? column.algorithm.algorithm : undefined}
      homePlus={isHomePlusColumn(column)}
      onretry={handleRetry}
      onremove={isJunk ? undefined : () => columnState.remove(column.id)}
    ></FeedLoadError>
  {:else}
    <div class="infinite-loading">
      {#if isLoading}
        <LoadingSpinner padding={0}></LoadingSpinner>
      {/if}

      {#if isComplete}
        <p class="infinite-nomore"><span>{$_('no_more')}</span></p>
      {/if}

      {#if isRetryLimit}
        <button onclick={handleResetLimit}>
          <Annoyed color="var(--danger-color)"></Annoyed>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style lang="postcss">
  .virtual-timeline {
    min-height: 100%;
  }

  .infinite-loading {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 56px;
  }
</style>
