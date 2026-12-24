<script lang="ts">
  import { untrack } from 'svelte';
  import VirtualList from '$lib/components/virtual/VirtualList.svelte';

  let { next, signal, onerror }: {
    next: string[];
    signal: { count: number };
    onerror: (error: unknown) => void;
  } = $props();

  let items = $state.raw(Array.from({ length: 10 }, (_, i) => `row-${i}`));

  $effect(() => {
    if (signal.count === 0) return;
    untrack(() => { items = next; });
  });
</script>

<svelte:boundary {onerror}>
  <VirtualList {items} getKey={(item) => item} scrollContainer={document.documentElement}>
    {#snippet children(item)}
      {#if item}
        <p>{item}</p>
      {/if}
    {/snippet}
  </VirtualList>

  {#snippet failed()}
    <p>failed</p>
  {/snippet}
</svelte:boundary>
