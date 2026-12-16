<script lang="ts">
  import {_} from 'tokimeki-i18n';
  import {settings} from '$lib/stores';
  import {formatDate} from '$lib/dateFormat';
  import {getRecordImages, getViewImages, hasGalleryImages} from '$lib/components/post/embedImages';
  import {getRecordAlts, getViewMediaEmbed} from '$lib/postEdit';
  import {AppBskyEmbedRecordWithMedia} from '$lib/atproto-guards';
  import type {PostView} from '$lib/types/atproto';
  import TimelineText from '$lib/components/post/TimelineText.svelte';
  import Images from '../../../routes/(app)/Images.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Repeat2 from '@lucide/svelte/icons/repeat-2';
  import Heart from '@lucide/svelte/icons/heart';

  let { uri, _agent } = $props();

  async function fetchVersions(): Promise<PostView[]> {
      const res = await _agent.xrpc.get('app.bsky.feed.getPostVersions', {uri});
      return res.versions ?? [];
  }

  let versions = $derived(fetchVersions());

  function versionLabel(index: number, total: number) {
      if (index === total - 1) {
          return $_('post_edit_history_original');
      }
      return index === 0 ? $_('post_edit_history_latest') : $_('post_edit_history_previous');
  }

  function sameList(a: string[], b: string[]) {
      return a.join('\u0000') === b.join('\u0000');
  }

  function recordMedia(record: any) {
      return AppBskyEmbedRecordWithMedia.isMain(record?.embed) ? record.embed.media : record?.embed;
  }
</script>

{#await versions}
  <LoadingSpinner></LoadingSpinner>
{:then list}
  <div class="edit-history">
    {#each list as version, index (version.cid)}
      {@const previous = list[index + 1]}
      {@const media = getViewMediaEmbed(version.embed)}
      {@const altChanged = !!previous && !sameList(getRecordAlts(version.record), getRecordAlts(previous.record))}
      {@const langChanged = !!previous && !sameList((version.record?.langs as string[] | undefined) ?? [], (previous.record?.langs as string[] | undefined) ?? [])}

      <section class="edit-history-version">
        <div class="edit-history-version__heading">
          <h3 class="edit-history-version__label">{versionLabel(index, list.length)}</h3>
          <p class="edit-history-version__date">{formatDate(new Date(version.editedAt ?? version.indexedAt), $settings.design?.datetimeFormat || 'yyyy-MM-dd HH:mm')}</p>
        </div>

        <p class="timeline__text edit-history-version__text">
          <TimelineText record={version.record} {_agent}></TimelineText>
        </p>

        {#if hasGalleryImages(media)}
          <div class="timeline-images-wrap">
            <Images images={getViewImages(media)} blobs={getRecordImages(recordMedia(version.record))} did={version.author.did}></Images>
          </div>
        {/if}

        {#if altChanged || langChanged}
          <div class="edit-history-version__changes">
            {#if altChanged}
              <span class="edit-history-version__change">{$_('post_edit_history_alt_changed')}</span>
            {/if}
            {#if langChanged}
              <span class="edit-history-version__change">{$_('post_edit_history_lang_changed')}</span>
            {/if}
          </div>
        {/if}

        {#if version.replyCount || version.repostCount || version.likeCount}
          <div class="edit-history-version__counts">
            {#if version.replyCount}
              <span class="edit-history-version__count"><MessageCircle size="14"></MessageCircle>{version.replyCount}</span>
            {/if}
            {#if version.repostCount}
              <span class="edit-history-version__count"><Repeat2 size="14"></Repeat2>{version.repostCount}</span>
            {/if}
            {#if version.likeCount}
              <span class="edit-history-version__count"><Heart size="14"></Heart>{version.likeCount}</span>
            {/if}
          </div>
        {/if}
      </section>
    {/each}
  </div>
{:catch}
  <div class="edit-history">
    <Notice text={$_('post_edit_history_failed')}></Notice>
  </div>
{/await}

<style lang="postcss">
  .edit-history-version {
      padding: 16px 0;
      border-bottom: 1px solid var(--border-color-1);

      &:first-child {
          padding-top: 0;
      }

      &:last-child {
          padding-bottom: 0;
          border-bottom: none;
      }

      &__heading {
          display: flex;
          align-items: baseline;
          gap: 8px;
          margin-bottom: 8px;
      }

      &__label {
          font-size: 14px;
          font-weight: bold;
          color: var(--text-color-1);
      }

      &__date {
          font-size: 13px;
          color: var(--timeline-date-color, var(--text-color-3));
          font-variant-numeric: tabular-nums;
      }

      &__text {
          margin-bottom: 0;
      }

      &__changes {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 8px;
      }

      &__change {
          font-size: 12px;
          font-weight: bold;
          padding: 2px 8px;
          border-radius: var(--radius-control, var(--border-radius-2));
          background: var(--bg-color-2);
          color: var(--text-color-2);
      }

      &__counts {
          display: flex;
          gap: 12px;
          margin-top: 8px;
          font-size: 13px;
          color: var(--text-color-3);
      }

      &__count {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-variant-numeric: tabular-nums;
      }
  }
</style>
