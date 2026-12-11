<script lang="ts">
  import type { Snippet } from 'svelte';
  import { settings, isDataSaving } from '$lib/stores';
  import MediaUnfoldButton from '$lib/components/post/MediaUnfoldButton.svelte';

  let { children }: { children: Snippet } = $props();

  let isFold = $state($settings?.design.postsImageLayout === 'folding' || $isDataSaving);
</script>

{#if isFold}
  <div class="video-fold">
    <MediaUnfoldButton kind="video" onclick={() => isFold = false}></MediaUnfoldButton>
  </div>
{:else}
  {@render children()}
{/if}

<style lang="postcss">
  .video-fold {
      margin-top: 16px;
  }
</style>
