<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  import type { Snippet } from 'svelte';
  import type { VisibleRange, ScrollToIndexOptions, ScrollState } from './types';
  import { FenwickTree } from './fenwick';
  import { diffKeys } from './key-diff';
  import { RowGeometry } from './row-geometry';
  import {
    DEFAULT_BUFFER_PX,
    DEFAULT_ITEM_HEIGHT,
    FALLBACK_RENDER_COUNT,
    MAX_COVER_PASSES,
    MAX_ROWS_PER_PASS,
    MIN_ESTIMATED_HEIGHT,
    REESTIMATE_RATIO,
    RESIZE_RECENT_SCROLL_MS,
    SCALE_TOLERANCE,
    SETTLE_IDLE_MS,
    TOP_LANDING_PX,
    TOUCH_IDLE_MS,
  } from './constants';

  interface Props<T> {
    items: T[];
    getKey: (item: T, index: number) => string;
    scrollContainer: HTMLElement | null | undefined;
    buffer?: number;
    bufferPx?: number;
    topMargin?: number;
    initialScrollState?: ScrollState | null;
    refreshToTop?: boolean;
    paused?: boolean;
    estimatedItemHeight?: number;
    onMeasuredAverage?: (average: number, count: number) => void;
    onRangeChange?: (range: VisibleRange) => void;
    onScroll?: () => void;
    children: Snippet<[T, number]>;
  }

  interface RowResize {
    index: number;
    delta: number;
    flexBottom: number | undefined;
  }

  interface Placement {
    index: number;
    y: number;
    scrollTop: (rowHeight: number) => number;
    lockY?: number;
  }

  let {
    items,
    getKey,
    scrollContainer,
    buffer,
    bufferPx = DEFAULT_BUFFER_PX,
    topMargin = 0,
    initialScrollState = null,
    refreshToTop = false,
    paused = false,
    estimatedItemHeight = DEFAULT_ITEM_HEIGHT,
    onMeasuredAverage,
    onRangeChange,
    onScroll,
    children
  }: Props<any> = $props();

  const tree = new FenwickTree();
  const rows = new RowGeometry();
  const knownHeights = new WeakMap<Element, number>();
  const rowObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleRowResize);

  let rangeStart = $state(0);
  let rangeEnd = $state(0);
  let rendered = $state.raw<{ items: any[]; keys: string[] }>({ items: [], keys: [] });
  let hasRestored = $state(false);
  let restoreDeferred = $state(false);

  let canvasEl: HTMLElement | null = null;
  let flowEl: HTMLElement | null = null;
  let currentKeys: string[] = [];

  let flowTop = 0;
  let canvasHeight = 0;
  let canvasWidth = 0;
  let viewportHeight = 0;
  let viewportKnown = false;
  let scrollTop = 0;
  let listOffset = 0;

  let rowsStale = true;
  let isReadWhileScaled = false;
  let frameQueued = false;
  let expansionDeferred = false;
  let isSettling = false;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let placement: Placement | null = null;
  let updateAnchor: { index: number; y: number } | null = null;
  let restoreLock: { index: number; y: number; scrollTop: number } | null = null;
  let keepViewAtTop = false;
  let isHeadingToTop = false;
  let ownScroll = false;
  let isTouching = false;
  let lastScrollAt = -Infinity;
  let lastTouchAt = -Infinity;
  let lastActivityAt = -Infinity;
  let unmeasuredEstimate = 0;
  let reported = { scrollTop: -1, canvasHeight: -1, start: -1, end: -1 };

  const isWindowScroll = $derived(
    typeof document !== 'undefined' &&
    (scrollContainer === document.documentElement || scrollContainer === document.body)
  );
  const keys = $derived(items.map((item, index) => getKey(item, index)));
  const indices = $derived(Array.from({ length: Math.max(0, rangeEnd - rangeStart) }, (_, i) => rangeStart + i));
  const restorePending = $derived(!!initialScrollState && !hasRestored && !restoreDeferred);

  function averageHeight(): number {
    return Math.max(MIN_ESTIMATED_HEIGHT, tree.measuredCount > 0 ? tree.measuredAverage : estimatedItemHeight);
  }

  function bufferDistance(): number {
    return buffer !== undefined ? buffer * averageHeight() : bufferPx;
  }

  function estimatedBelow(index: number): number {
    return tree.total - tree.prefixSum(index);
  }

  function readScrollTop(): number {
    return isWindowScroll ? window.scrollY : scrollContainer?.scrollTop ?? 0;
  }

  function containerTop(): number {
    return isWindowScroll || !scrollContainer ? 0 : scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
  }

  function isSmoothScrolling(): boolean {
    return !!scrollContainer && 'smoothScrolling' in scrollContainer.dataset;
  }

  function readView(): void {
    if (!canvasEl) return;
    scrollTop = readScrollTop();
    listOffset = canvasEl.getBoundingClientRect().top - containerTop() + scrollTop;
  }

  function writeScrollTop(value: number): void {
    if (!scrollContainer || isSmoothScrolling() || Math.abs(value - scrollTop) < 0.5) return;
    ownScroll = true;
    if (isWindowScroll) window.scrollTo(0, value);
    else scrollContainer.scrollTop = value;
    scrollTop = value;
  }

  function placeFlow(top: number): void {
    if (top === flowTop) return;
    flowTop = top;
    if (flowEl) flowEl.style.top = `${top}px`;
  }

  function sizeCanvas(height: number): void {
    const next = Math.max(0, height);
    if (Math.abs(next - canvasHeight) < 0.5) return;
    canvasHeight = next;
    if (canvasEl) canvasEl.style.height = `${next}px`;
  }

  function growCanvas(height: number): void {
    if (height <= canvasHeight) return;
    const wasEndVisible = scrollTop - listOffset + viewportHeight > canvasHeight;
    sizeCanvas(height);
    if (wasEndVisible) void canvasEl?.offsetHeight;
  }

  function rowElement(index: number): HTMLElement | undefined {
    if (!flowEl || index < rangeStart || index >= rangeEnd) return undefined;
    return flowEl.children[index - rangeStart] as HTMLElement | undefined;
  }

  function readScale(): number {
    if (!canvasEl || canvasHeight < 1) return 1;
    const scale = canvasEl.getBoundingClientRect().height / canvasHeight;
    return scale > 0 && Math.abs(scale - 1) > SCALE_TOLERANCE ? scale : 1;
  }

  function readFlexBottom(row: HTMLElement, originY: number, scale: number): number | undefined {
    let bottom: number | undefined;
    for (const child of row.querySelectorAll('[data-vl-flex]')) {
      const rect = child.getBoundingClientRect();
      const height = rect.height / scale;
      const previous = knownHeights.get(child);
      knownHeights.set(child, height);
      if (previous !== undefined && previous !== height) bottom = (rect.bottom - originY) / scale - (height - previous);
    }
    return bottom;
  }

  function readRows(): RowResize[] {
    const resized: RowResize[] = [];
    if (!flowEl || !canvasEl) return resized;
    if (flowEl.childElementCount !== rangeEnd - rangeStart) flushSync();

    const base = flowEl.getBoundingClientRect();
    if (base.width === 0) return resized;
    const scale = readScale();
    const width = base.width / scale;
    if (Math.abs(width - canvasWidth) > 1) {
      if (canvasWidth > 0) tree.clearMeasured();
      canvasWidth = width;
    }

    rows.begin(rangeStart);
    let index = rangeStart;
    for (let el = flowEl.firstElementChild as HTMLElement | null; el; el = el.nextElementSibling as HTMLElement | null) {
      const rect = el.getBoundingClientRect();
      const height = rect.height / scale;
      const previous = knownHeights.get(el);
      if (previous !== height) {
        knownHeights.set(el, height);
        const flexBottom = readFlexBottom(el, base.top, scale);
        if (previous !== undefined) resized.push({ index, delta: height - previous, flexBottom });
      }
      tree.setMeasured(index, height);
      rows.push((rect.top - base.top) / scale, (rect.bottom - base.top) / scale);
      index++;
    }
    rowsStale = false;
    isReadWhileScaled = scale !== 1;
    return resized;
  }

  function anchorIndex(): number {
    return rows.firstStartingFrom(scrollTop - listOffset + topMargin - 1 - flowTop);
  }

  function absorbResizes(resized: RowResize[]): void {
    if (resized.length === 0) return;
    if (restoreLock) {
      let shift = 0;
      for (const { index, delta } of resized) if (index < restoreLock.index) shift += delta;
      placeFlow(flowTop - shift);
      return;
    }
    if (rangeStart === 0 && scrollTop <= topMargin && !keepViewAtTop) return;

    const viewTop = scrollTop - listOffset;
    const heading = viewTop + topMargin - flowTop;
    const gaze = heading + (viewportHeight - topMargin) * 0.5;
    const anchor = anchorBefore(resized, heading - 1);
    const followsGaze = anchor >= rows.end || performance.now() - lastActivityAt < RESIZE_RECENT_SCROLL_MS;
    let pushed = 0;
    let shift = 0;
    for (const { index, delta, flexBottom } of resized) {
      const bottom = flexBottom ?? rows.bottom(index) - delta;
      const isJudgedByGaze = flexBottom !== undefined || followsGaze && (index === anchor || index === anchor - 1);
      if (isJudgedByGaze ? bottom - pushed <= gaze : index < anchor) shift += delta;
      pushed += delta;
    }
    if (shift !== 0) placeFlow(flowTop - shift);
  }

  function anchorBefore(resized: RowResize[], y: number): number {
    let from = rows.first;
    let pushed = 0;
    for (const { index, delta } of resized) {
      const candidate = Math.max(from, rows.firstStartingFrom(y + pushed));
      if (candidate <= index) return candidate;
      from = index + 1;
      pushed += delta;
    }
    return Math.max(from, rows.firstStartingFrom(y + pushed));
  }

  function refreshRows(): void {
    absorbResizes(readRows());
  }

  function commitRange(start: number, end: number): void {
    if (start === rangeStart) {
      rangeEnd = end;
      rowsStale = true;
      return;
    }
    const lowest = Math.max(start, rangeStart);
    const highest = Math.min(end, rangeEnd) - 1;
    const anchor = Math.max(lowest, Math.min(highest, rows.firstEndingAfter(scrollTop - listOffset - flowTop)));
    const y = flowTop + rows.top(anchor);
    rangeStart = start;
    rangeEnd = end;
    flushSync();
    readRows();
    placeFlow(y - rows.top(anchor));
  }

  function relocate(): void {
    const count = items.length;
    sizeCanvas(tree.total);
    if (scrollTop - listOffset + viewportHeight > canvasHeight) readView();
    const slack = Math.min(averageHeight(), bufferDistance());
    const viewTop = scrollTop - listOffset;
    const atEnd = viewTop > 0 && viewTop + viewportHeight >= canvasHeight - 1;
    const start = atEnd ? Math.max(tree.reachUp(count, viewportHeight + slack), count - MAX_ROWS_PER_PASS) : tree.findIndex(viewTop);
    const y = tree.prefixSum(start);
    const end = atEnd ? count : Math.min(tree.reachDown(start, viewTop + viewportHeight - y + slack), start + MAX_ROWS_PER_PASS);
    rangeStart = start;
    rangeEnd = end;
    flushSync();
    readRows();
    placeFlow(atEnd ? canvasHeight - rows.extent : y);
  }

  function coverView(): void {
    const count = items.length;
    let isFresh = false;
    for (let pass = 0; pass < MAX_COVER_PASSES; pass++) {
      const viewTop = scrollTop - listOffset;
      const viewBottom = viewTop + viewportHeight;
      const first = flowTop;
      const last = flowTop + rows.extent;

      if (rows.count === 0 || last < viewTop - viewportHeight && rangeEnd < count || first > viewBottom + viewportHeight && rangeStart > 0) {
        relocate();
        isFresh = true;
        continue;
      }

      const isCovered = (rangeStart === 0 || first <= viewTop) && (rangeEnd === count || last >= viewBottom);
      if (isCovered && isFresh && pass > 0) {
        requestFrame();
        return;
      }

      const margin = isCovered ? bufferDistance() : 0;
      const reach = Math.pow(2, pass);
      const average = averageHeight();
      const slack = isCovered ? Math.min(average, margin * 0.25) : 0;
      const extra = (missing: number) => missing * reach + (missing > average ? slack : 0);
      const missingAbove = first - (viewTop - margin);
      const missingBelow = viewBottom + margin - last;
      let start = rangeStart;
      let end = rangeEnd;
      if (missingAbove > 0 && start > 0) start = Math.max(tree.reachUp(start, extra(missingAbove)), start - MAX_ROWS_PER_PASS);
      if (missingBelow > 0 && end < count) end = Math.min(tree.reachDown(end, extra(missingBelow)), end + MAX_ROWS_PER_PASS);

      if (isCovered) {
        const limit = Math.max(5, Math.ceil(viewportHeight / average / 2));
        end = Math.min(end, rangeEnd + limit);
        start = Math.max(start, rangeStart - limit + (end - rangeEnd));
      }

      const keep = bufferDistance() * (start !== rangeStart || end !== rangeEnd ? 1.25 : 1.5);
      if (start === rangeStart && missingAbove <= 0) start = Math.max(start, Math.min(rows.firstEndingAfter(viewTop - keep - flowTop), rangeEnd - 1));
      if (end === rangeEnd && missingBelow <= 0) end = Math.max(start + 1, Math.min(end, rows.firstStartingFrom(viewBottom + keep - flowTop)));
      if (start === rangeStart && end === rangeEnd) return;

      if (!isFresh) {
        isFresh = true;
        const before = flowTop;
        const extent = rows.extent;
        refreshRows();
        if (flowTop !== before || rows.extent !== extent) continue;
      }

      commitRange(start, end);
      if (isCovered) {
        requestFrame();
        return;
      }
      if (rowsStale) {
        flushSync();
        readRows();
      }
    }
    requestFrame();
  }

  function recoverView(): void {
    if (rowsStale) refreshRows();
    holdRestoredRow();
    coverView();
  }

  function fitHead(isIdle: boolean): boolean {
    const isSmooth = isSmoothScrolling();
    if (isSmooth) isHeadingToTop = true;
    else if (isIdle || scrollTop > TOP_LANDING_PX) isHeadingToTop = false;

    const gap = Math.round(flowTop - tree.prefixSum(rangeStart));
    if (Math.abs(gap) < 1) return false;
    if (isSmooth) {
      const travelled = Math.max(0, reported.scrollTop - scrollTop);
      const remaining = Math.max(0, scrollTop - listOffset - viewportHeight * 0.25);
      if (travelled === 0 && remaining > 0) return false;
      placeFlow(flowTop - (remaining > 0 ? gap * travelled / (travelled + remaining) : gap));
      keepViewAtTop = false;
      return true;
    }

    const viewTop = scrollTop - listOffset;
    const landing = isHeadingToTop ? Math.max(topMargin, TOP_LANDING_PX) : topMargin;
    if (scrollTop <= landing && (gap > 0 || refreshToTop || !keepViewAtTop)) {
      placeFlow(flowTop - gap);
      keepViewAtTop = false;
      return true;
    }

    const isUrgent = gap < 0
      ? viewTop < viewportHeight
      : rangeStart === 0 && flowTop > viewTop - viewportHeight * 0.5;
    if (!isUrgent && !(isIdle && (rangeStart === 0 || viewTop < viewportHeight * 2))) return false;

    const shift = Math.max(-gap, -scrollTop);
    if (shift === 0) return false;
    placeFlow(flowTop + shift);
    sizeCanvas(canvasHeight + shift);
    writeScrollTop(scrollTop + shift);
    keepViewAtTop = false;
    return true;
  }

  function alignHead(isIdle: boolean): boolean {
    const hasShifted = fitHead(isIdle);
    if (hasShifted && !isSmoothScrolling()) fitHead(isIdle);
    return hasShifted;
  }

  function fitTail(isIdle: boolean): boolean {
    if (rowsStale || rangeEnd <= rangeStart) return false;
    const bottom = flowTop + rows.extent;
    const viewBottom = scrollTop - listOffset + viewportHeight;
    if (rangeEnd >= items.length) {
      sizeCanvas(bottom);
      return bottom < viewBottom;
    }
    const needed = Math.max(bottom + estimatedBelow(rangeEnd), viewBottom);
    if (needed > canvasHeight || isIdle && canvasHeight > needed + viewportHeight) sizeCanvas(needed);
    return false;
  }

  function followClampedScroll(): void {
    const before = scrollTop;
    readView();
    if (scrollTop === before) return;
    coverView();
    fitTail(false);
  }

  function holdRestoredRow(): void {
    if (!restoreLock) return;
    if (!rows.has(restoreLock.index)) {
      restoreLock = null;
      return;
    }
    const drift = listOffset + flowTop + rows.top(restoreLock.index) - scrollTop - restoreLock.y;
    if (Math.abs(drift) >= 1) {
      writeScrollTop(scrollTop + drift);
      readView();
      restoreLock.scrollTop = scrollTop;
    }
  }

  function updateFrame(isIdle: boolean): void {
    if (!canvasEl || !scrollContainer || paused || placement || items.length === 0 || viewportHeight === 0) return;
    if (restorePending) return;

    readView();
    if (rowsStale) refreshRows();
    holdRestoredRow();
    coverView();
    if (alignHead(isIdle)) recoverView();
    if (fitTail(isIdle)) followClampedScroll();
    if (keepViewAtTop && scrollTop - listOffset > viewportHeight) keepViewAtTop = false;
  }

  function notify(): void {
    const hasMoved = reported.start !== rangeStart || reported.end !== rangeEnd;
    if (!hasMoved && reported.scrollTop === scrollTop && reported.canvasHeight === canvasHeight) return;
    reported = { scrollTop, canvasHeight, start: rangeStart, end: rangeEnd };
    onScroll?.();
    if (hasMoved) onRangeChange?.({ start: rangeStart, end: rangeEnd });
  }

  function requestFrame(): void {
    if (frameQueued) return;
    frameQueued = true;
    requestAnimationFrame(runFrame);
  }

  function runFrame(): void {
    frameQueued = false;
    if (!canvasEl) return;
    if (expansionDeferred) {
      expansionDeferred = false;
      requestFrame();
      return;
    }
    const isIdle = isSettling;
    isSettling = false;
    if (isIdle && scrollTop - listOffset < viewportHeight * 2) refineEstimates();
    if (isIdle && isReadWhileScaled) rowsStale = true;
    updateFrame(isIdle);
    notify();
    if (!isIdle || isReadWhileScaled) scheduleSettle();
    else if (tree.measuredCount > 0) onMeasuredAverage?.(tree.measuredAverage, tree.measuredCount);
  }

  function isInteracting(): boolean {
    const now = performance.now();
    if (isTouching || now - lastTouchAt < TOUCH_IDLE_MS || now - lastScrollAt < SETTLE_IDLE_MS) return true;
    if (!scrollContainer) return false;
    const st = readScrollTop();
    const { scrollHeight, clientHeight } = scrollContainer;
    return st < 0 || st > scrollHeight - clientHeight + 1;
  }

  function scheduleSettle(): void {
    if (settleTimer === null) settleTimer = setTimeout(settle, SETTLE_IDLE_MS);
  }

  function cancelSettle(): void {
    if (settleTimer !== null) clearTimeout(settleTimer);
    settleTimer = null;
  }

  function settle(): void {
    settleTimer = null;
    if (isInteracting()) {
      scheduleSettle();
      return;
    }
    isSettling = true;
    requestFrame();
  }

  function refineEstimates(): void {
    const average = averageHeight();
    if (tree.measuredCount === 0 || Math.abs(average - unmeasuredEstimate) <= unmeasuredEstimate * REESTIMATE_RATIO) return;
    unmeasuredEstimate = average;
    tree.rebuildWithAverage(average);
  }

  function handleScroll(): void {
    if (ownScroll) {
      ownScroll = false;
    } else if (!restoreLock || Math.abs(readScrollTop() - restoreLock.scrollTop) >= 1) {
      markActivity();
    }
    requestFrame();
  }

  function markActivity(): void {
    lastScrollAt = performance.now();
    lastActivityAt = lastScrollAt;
    restoreLock = null;
  }

  function handleTouch(event: Event): void {
    isTouching = event.type === 'touchstart' || event.type === 'touchmove';
    markActivity();
    lastTouchAt = lastScrollAt;
  }

  function handleScrollEnd(): void {
    lastScrollAt = -Infinity;
    lastTouchAt = -Infinity;
    cancelSettle();
    settle();
  }

  function handleRowResize(): void {
    rowsStale = true;
    if (!canvasEl || paused || placement || rangeEnd <= rangeStart) return;
    readView();
    refreshRows();
    if (rangeStart === 0 && alignHead(false)) recoverView();
    fitTail(false);
    requestFrame();
  }

  function initialEnd(): number {
    if (!viewportKnown || restorePending) return 0;
    const count = viewportHeight > 0
      ? Math.ceil((viewportHeight + bufferDistance()) / averageHeight()) + 1
      : FALLBACK_RENDER_COUNT;
    return Math.min(items.length, count);
  }

  function showFromTop(): void {
    restoreLock = null;
    rangeStart = 0;
    rangeEnd = initialEnd();
    rows.begin(0);
    rowsStale = true;
    placeFlow(0);
  }

  function resetItems(): void {
    tree.clear();
    rows.begin(0);
    rangeStart = 0;
    rangeEnd = 0;
    restoreLock = null;
    updateAnchor = null;
    placement = null;
    placeFlow(0);
    sizeCanvas(0);
  }

  function populateItems(): void {
    unmeasuredEstimate = averageHeight();
    tree.buildWithCallback(items.length, () => unmeasuredEstimate);
    showFromTop();
    sizeCanvas(Math.max(tree.total, restorePending ? (initialScrollState?.scrollTop ?? 0) + 1000 : 0));
  }

  function prependItems(count: number): void {
    const average = averageHeight();
    tree.prependWithCallback(count, () => average);
    if (isAtTop()) {
      if (refreshToTop) {
        showFromTop();
        return;
      }
      keepViewAtTop = true;
    }
    rangeStart += count;
    rangeEnd += count;
    rows.first += count;
    if (restoreLock) restoreLock.index += count;
  }

  function isAtTop(): boolean {
    return !!canvasEl && readScrollTop() <= topMargin;
  }

  function remapItems(previous: string[], next: string[]): void {
    restoreLock = null;
    const average = averageHeight();
    const nextIndex = new Map(next.map((key, index) => [key, index]));
    const heights = new Float64Array(next.length).fill(average);
    const measured = new Uint8Array(next.length);
    for (let i = 0; i < previous.length; i++) {
      const index = nextIndex.get(previous[i]);
      if (index === undefined || !tree.isMeasured(i)) continue;
      heights[index] = tree.get(i);
      measured[index] = 1;
    }
    tree.buildWithMeasured(next.length, (i) => heights[i], (i) => measured[i] === 1);

    if ((nextIndex.get(previous[0]) ?? 0) > 0 && isAtTop()) {
      if (refreshToTop) {
        showFromTop();
        return;
      }
      keepViewAtTop = true;
    }

    const preferred = anchorIndex();
    const survivor = findSurvivor(previous, nextIndex, preferred);
    if (survivor === null) {
      const start = tree.findIndex(scrollTop - listOffset);
      const y = tree.prefixSum(start);
      rangeStart = start;
      rangeEnd = Math.min(tree.reachDown(start, scrollTop - listOffset + viewportHeight - y), start + MAX_ROWS_PER_PASS);
      updateAnchor = { index: start, y };
    } else {
      const index = nextIndex.get(previous[survivor])!;
      updateAnchor = { index, y: flowTop + rows.top(survivor) };
      const above = survivor - rangeStart;
      const below = rangeEnd - survivor;
      rangeStart = Math.max(0, index - above);
      rangeEnd = Math.min(next.length, index + below);
    }
    rows.begin(rangeStart);
    rowsStale = true;
  }

  function findSurvivor(previous: string[], nextIndex: Map<string, number>, preferred: number): number | null {
    for (let i = Math.max(rows.first, preferred); i < rows.end; i++) {
      if (nextIndex.has(previous[i])) return i;
    }
    for (let i = Math.min(rows.end, preferred) - 1; i >= rows.first; i--) {
      if (nextIndex.has(previous[i])) return i;
    }
    return null;
  }

  function syncItems(next: string[]): void {
    const previous = currentKeys;
    const change = diffKeys(previous, next);
    currentKeys = next;
    rendered = { items, keys: next };
    if (change.type === 'same') return;
    if (next.length === 0) {
      resetItems();
      return;
    }
    if (previous.length === 0) {
      populateItems();
    } else if (change.type === 'append') {
      const average = averageHeight();
      tree.extendWithCallback(change.count, () => average);
    } else if (change.type === 'prepend') {
      prependItems(change.count);
    } else {
      remapItems(previous, next);
    }
    growCanvas(tree.total + Math.max(0, flowTop - tree.prefixSum(rangeStart)));
    requestFrame();
  }

  function finishItems(): void {
    const anchor = updateAnchor;
    updateAnchor = null;
    if (anchor && flowEl) {
      readRows();
      if (rows.has(anchor.index)) placeFlow(anchor.y - rows.top(anchor.index));
    }
    restoreInitialState();
  }

  function restoreInitialState(): void {
    if (!scrollContainer || !initialScrollState || hasRestored || viewportHeight === 0 || items.length === 0) return;
    if (restoreScrollState(initialScrollState)) return;
    restoreDeferred = true;
    if (rangeEnd === 0) showFromTop();
    requestFrame();
  }

  $effect.pre(() => {
    const next = keys;
    untrack(() => syncItems(next));
  });

  $effect(() => {
    void keys;
    void initialScrollState;
    untrack(finishItems);
  });

  $effect(() => {
    if (!paused) requestFrame();
  });

  function schedulePlacement(next: Placement): void {
    placement = next;
    restoreLock = null;
    tick().then(applyPlacement);
  }

  function applyPlacement(): void {
    const target = placement;
    placement = null;
    if (!target || !canvasEl || !scrollContainer) return;
    readView();
    readRows();
    if (!rows.has(target.index)) {
      requestFrame();
      return;
    }
    placeFlow(target.y - rows.top(target.index));
    const next = Math.max(0, target.scrollTop(rows.bottom(target.index) - rows.top(target.index)));
    sizeCanvas(Math.max(canvasHeight, next - listOffset + viewportHeight));
    writeScrollTop(next);
    readView();
    if (viewportHeight > 0) {
      coverView();
      if (fitTail(false)) followClampedScroll();
    }
    if (target.lockY !== undefined) restoreLock = { index: target.index, y: target.lockY, scrollTop };
    requestFrame();
  }

  function indexOfState(state: ScrollState): number {
    if (state.key && currentKeys[state.index] !== state.key) {
      const index = currentKeys.indexOf(state.key);
      if (index >= 0) return index;
    }
    return state.index;
  }

  export function scrollToIndex(index: number, options: ScrollToIndexOptions = {}): void {
    if (!scrollContainer || !canvasEl || index < 0 || index >= items.length) return;
    const { align = 'start', offset = 0 } = options;
    readView();
    let y = tree.prefixSum(index);
    if (!rowsStale && rows.has(index)) {
      y = flowTop + rows.top(index);
    } else {
      rangeStart = Math.max(tree.reachUp(index, viewportHeight), index - MAX_ROWS_PER_PASS);
      rangeEnd = Math.min(tree.reachDown(index, viewportHeight), index + MAX_ROWS_PER_PASS);
      rowsStale = true;
    }
    schedulePlacement({
      index,
      y,
      scrollTop: (rowHeight) => {
        const free = viewportHeight - topMargin - rowHeight;
        const lead = align === 'center' ? free / 2 : align === 'end' ? free : 0;
        return y + listOffset - topMargin - lead + offset;
      },
    });
  }

  export function restoreScrollState(state: ScrollState): boolean {
    if (!state || !scrollContainer || !canvasEl) return false;

    const savedWidth = state.heightsWidth ?? 0;
    const width = canvasEl.clientWidth || canvasWidth;
    if (state.heights?.length > 0 && (savedWidth <= 0 || width <= 0 || Math.abs(width - savedWidth) <= 1)) {
      const saved = new Map(state.heights);
      let sum = 0;
      for (const height of saved.values()) sum += height;
      unmeasuredEstimate = Math.max(MIN_ESTIMATED_HEIGHT, sum / saved.size);
      tree.buildWithMeasured(
        items.length,
        (i) => saved.get(currentKeys[i]) ?? unmeasuredEstimate,
        (i) => saved.has(currentKeys[i])
      );
    }

    const index = indexOfState(state);
    if (index < 0 || index >= items.length) return false;

    hasRestored = true;
    expansionDeferred = true;
    readView();
    const savedScrollTop = Math.max(0, state.scrollTop ?? tree.prefixSum(index));
    const visualY = state.visualY ?? (topMargin - (state.offset ?? 0));
    rangeStart = tree.reachUp(index, Math.max(0, visualY));
    rangeEnd = tree.reachDown(index, Math.max(0, viewportHeight - visualY));
    rowsStale = true;
    schedulePlacement({
      index,
      y: Math.max(0, savedScrollTop - listOffset + visualY),
      scrollTop: () => savedScrollTop,
      lockY: savedScrollTop > 0 ? visualY : undefined,
    });
    return true;
  }

  export function getScrollInfo(): { scrollTop: number; viewportHeight: number; totalHeight: number; distanceFromBottom: number } {
    const top = readScrollTop();
    const height = scrollContainer ? (isWindowScroll ? window.innerHeight : scrollContainer.clientHeight) : viewportHeight;
    const total = scrollContainer ? scrollContainer.scrollHeight : canvasHeight;
    return { scrollTop: top, viewportHeight: height, totalHeight: total, distanceFromBottom: total - top - height };
  }

  function captureScrollState(includeHeights: boolean): ScrollState | null {
    if (items.length === 0) return null;
    if (canvasEl?.isConnected && scrollContainer) {
      readView();
      if (rowsStale) refreshRows();
    }
    const index = Math.max(0, Math.min(items.length - 1, rows.count > 0 ? Math.min(anchorIndex(), rows.end - 1) : 0));
    const visualY = rows.has(index) ? listOffset + flowTop + rows.top(index) - scrollTop : undefined;
    return {
      index,
      key: currentKeys[index],
      offset: visualY === undefined ? 0 : topMargin - visualY,
      scrollTop,
      visualY,
      heights: includeHeights ? measuredEntries() : [],
      ...(includeHeights ? { heightsWidth: canvasWidth } : {}),
    };
  }

  function measuredEntries(): [string, number][] {
    const entries: [string, number][] = [];
    for (let i = 0; i < Math.min(currentKeys.length, tree.length); i++) {
      if (tree.isMeasured(i)) entries.push([currentKeys[i], tree.get(i)]);
    }
    return entries;
  }

  export function getScrollState(): ScrollState | null {
    return captureScrollState(true);
  }

  export function getScrollStateLightweight(): ScrollState | null {
    return captureScrollState(false);
  }

  export function getPositionForIndex(index: number): number {
    return index < 0 || index >= items.length ? 0 : tree.prefixSum(index);
  }

  export function getTreeDiagnostics(): { total: number; length: number; measuredCount: number; averageHeight: number } {
    return { total: tree.total, length: tree.length, measuredCount: tree.measuredCount, averageHeight: averageHeight() };
  }

  export function getLayoutDiagnostics(): {
    flowTop: number; canvasHeight: number; rangeStart: number; rangeEnd: number;
    headroom: number; topGap: number; bottomGap: number;
  } {
    return {
      flowTop, canvasHeight, rangeStart, rangeEnd,
      headroom: flowTop - tree.prefixSum(rangeStart),
      topGap: flowTop,
      bottomGap: canvasHeight - flowTop - (flowEl?.offsetHeight ?? 0),
    };
  }

  export function getHeightSnapshot(): { width: number; entries: [string, number][] } {
    return { width: canvasWidth, entries: measuredEntries() };
  }

  export function prepareForIndex(index: number): void {
    if (index < 0 || index >= items.length || index >= rangeStart && index < rangeEnd || rangeEnd <= rangeStart) return;
    readView();
    refreshRows();
    commitRange(Math.min(rangeStart, index), Math.max(rangeEnd, index + 1));
  }

  export function getItemElement(index: number): HTMLElement | undefined {
    return rowElement(index);
  }

  function observeRow(element: HTMLElement) {
    rowObserver?.observe(element);
    return () => rowObserver?.unobserve(element);
  }

  function measureViewport(): void {
    const height = isWindowScroll ? window.innerHeight : scrollContainer?.clientHeight ?? 0;
    if (viewportKnown && (height === viewportHeight || height === 0)) return;
    viewportHeight = height;
    viewportKnown = true;
    if (rangeEnd === 0 && items.length > 0) showFromTop();
    restoreInitialState();
    requestFrame();
  }

  function handleViewportResize(): void {
    const before = viewportHeight;
    measureViewport();
    if (viewportHeight > before) updateFrame(false);
  }

  function keepReadingPositionWithoutAnchoring(): () => void {
    const content = isWindowScroll ? document.body : scrollContainer;
    if (!content || !scrollContainer || getComputedStyle(scrollContainer).overflowAnchor === 'auto') return () => {};
    readView();
    let lastOffset = listOffset;
    const observer = new ResizeObserver(() => {
      readView();
      const delta = listOffset - lastOffset;
      if (Math.abs(delta) >= 1 && !placement && scrollTop > lastOffset) writeScrollTop(scrollTop + delta);
      lastOffset = listOffset;
    });
    for (const child of content.children) observer.observe(child);
    return () => observer.disconnect();
  }

  function attachCanvas(element: HTMLElement) {
    const target: HTMLElement | Window = isWindowScroll ? window : scrollContainer!;
    const listeners: [string, (event: Event) => void][] = [
      ['scroll', handleScroll],
      ['scrollend', handleScrollEnd],
      ['wheel', markActivity],
      ['pointerdown', markActivity],
      ['touchstart', handleTouch],
      ['touchmove', handleTouch],
      ['touchend', handleTouch],
      ['touchcancel', handleTouch],
    ];

    return untrack(() => {
      canvasEl = element;
      flowEl = element.firstElementChild as HTMLElement;
      element.style.height = `${canvasHeight}px`;
      flowEl.style.top = `${flowTop}px`;
      for (const [type, handler] of listeners) target.addEventListener(type, handler, { passive: true });

      const viewportObserver = isWindowScroll ? null : new ResizeObserver(handleViewportResize);
      if (viewportObserver) viewportObserver.observe(scrollContainer!);
      else window.addEventListener('resize', handleViewportResize, { passive: true });
      viewportKnown = false;
      measureViewport();
      const stopKeeping = keepReadingPositionWithoutAnchoring();

      return () => {
        cancelSettle();
        viewportObserver?.disconnect();
        window.removeEventListener('resize', handleViewportResize);
        for (const [type, handler] of listeners) target.removeEventListener(type, handler);
        stopKeeping();
        canvasEl = null;
        flowEl = null;
      };
    });
  }
</script>

{#if scrollContainer}
  <div class="virtual-list vl-canvas" class:virtual-list--restoring={restorePending} {@attach attachCanvas}>
    <div class="vl-flow">
      {#each indices as index (rendered.keys[index])}
        <div class="virtual-item" data-virtual-key={rendered.keys[index]} {@attach observeRow}>
          {@render children(rendered.items[index], index)}
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .vl-canvas {
    position: relative;
    overflow-anchor: auto;
  }

  .virtual-list--restoring {
    opacity: 0;
  }

  .vl-flow {
    position: absolute;
    left: 0;
    right: 0;
    contain: layout;
    overflow-anchor: none;
  }

  .virtual-item {
    overflow-anchor: none;
  }
</style>
