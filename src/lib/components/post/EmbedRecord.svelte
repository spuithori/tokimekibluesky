<script lang="ts">
  import { agent, settings } from "$lib/stores";
  import {formatDate} from "$lib/dateFormat";
  import { AppBskyEmbedExternal, AppBskyEmbedRecord, AppBskyEmbedVideo, AppBskyFeedPost, AppBskyFeedDefs, AppBskyGraphDefs } from "$lib/atproto-guards";
  import { getViewImages, getRecordImages, hasGalleryImages } from "$lib/components/post/embedImages";
  import {_} from "tokimeki-i18n";
  import Avatar from "../../../routes/(app)/Avatar.svelte";
  import Images from "../../../routes/(app)/Images.svelte";
  import {contentLabelling, detectWarn, keywordFilter} from "$lib/timelineFilter";
  import TimelineWarn from "$lib/components/post/TimelineWarn.svelte";
  import {createThreadOpener} from "$lib/components/thread/threadNav";
  import {keywordMuteState} from "$lib/classes/keywordMuteState.svelte";
  import EmbedExternal from "$lib/components/post/EmbedExternal.svelte";
  import VideoFold from "$lib/components/post/VideoFold.svelte";
  import EmbedRecord from './EmbedRecord.svelte'
  import {intlRelativeTimeFormatState} from "$lib/classes/intlRelativeTimeFormatState.svelte";
  import FeedsItem from "$lib/components/feeds/FeedsItem.svelte";
  import StarterPackEmbed from "$lib/components/starterpack/StarterPackEmbed.svelte";
  import OfficialListItem from "$lib/components/list/OfficialListItem.svelte";
  import {appState} from "$lib/classes/appState.svelte";
  import Pencil from '@lucide/svelte/icons/pencil';

  let { record, _agent = $agent, isChild = false, isPublish = false, quotedCid = undefined } = $props();

  let isEditedAfterQuote = $derived(!!record.editedAt && !!quotedCid && quotedCid !== record.cid);

  const openThread = createThreadOpener();

  if (isPublish) {
    record.value = record.record;
  }

  let moderateData = contentLabelling(record, _agent.did(), $settings, appState.labelDefs.current);

  let isWarn = detectWarn(moderateData, 'contentView');

  let isMuteDisplay = $state(false);
  let isMuted = $state(record.author?.viewer?.muted);


  if (record.value?.text && keywordFilter(keywordMuteState.formattedKeywords, record.value.text, record.indexedAt)) {
      isMuted = true;
  }

  function handlePostClick(e) {
      e.preventDefault();

      if (!record?.uri) {
          return false;
      }

      if (!AppBskyFeedPost.isRecord(record.value)) {
          return false;
      }

      let formattedPost = {
          ...record,
          record: record.value,
          viewer: record.viewer ?? {},
      }

      if (hasGalleryImages(record?.embeds[0])) {
          formattedPost.embed = record.embeds[0];
      }

      openThread({post: formattedPost}, _agent);
  }
</script>

{#if AppBskyGraphDefs.isListView(record)}
  <OfficialListItem {_agent} list={record}></OfficialListItem>
{:else if AppBskyFeedDefs.isGeneratorView(record)}
  <FeedsItem {_agent} feed={record} layout="embed"></FeedsItem>
{:else if AppBskyGraphDefs.isStarterPackViewBasic(record)}
  <StarterPackEmbed {_agent} starterPackBasic={record}></StarterPackEmbed>
{:else}
<div class="timeline-external timeline-external--record" data-aturi={record?.uri}>
  {#if (isMuted && !isMuteDisplay)}
    <div class="thread-notice thread-notice--quote" class:thread-notice--shown={isMuteDisplay}>
      <p class="thread-notice__text">{$_('muted_user_embed')}<br>
        <button class="text-button" onclick={() => {isMuteDisplay = true}}>{$_('show_button')}</button></p>
    </div>
  {/if}

  <div class="timeline-external__content">
    {#if isWarn && isWarn?.for === 'content'}
      <TimelineWarn labels={isWarn.labels} behavior={isWarn.behavior}></TimelineWarn>
    {/if}

    {#if record.author}
    <div class="timeline-external-heading">
      <div class="timeline-external-avatar">
        <Avatar href="/profile/{ record.author.handle }"
                avatar={ record.author.avatar }
                handle={ record.author.handle }
                profile={ record.author }
                {_agent}></Avatar>
      </div>

      <div class="timeline__meta">
        <p class="timeline__user">{ record.author.displayName || record.author.handle }</p>
        <p class="timeline__date">
          {#if $settings?.design.absoluteTime}
            <span>{formatDate(new Date(record.indexedAt), $settings.design?.datetimeFormat || 'yyyy-MM-dd HH:mm')}</span>
          {:else}
            <span>{intlRelativeTimeFormatState.format({ laterDate: new Date(record.indexedAt) })}</span>
          {/if}

          {#if record.editedAt}
            <span class="timeline__edited" aria-label={$_('post_edited')}><Pencil size="12" strokeWidth="2.25"></Pencil></span>
          {/if}
        </p>
      </div>
    </div>
    {/if}

    {#if (AppBskyFeedPost.isRecord(record.value))}
      <p class="timeline-external__description">
        {record.value.text}
      </p>
    {/if}

    {#if isEditedAfterQuote}
      <p class="embed-record-edited">{$_('post_edited_after_quote')}</p>
    {/if}

    {#if !isChild}
      {#if (hasGalleryImages(record?.embeds[0]))}
        <div class="timeline-images-wrap timeline-images-wrap--record">
          {#if isWarn && isWarn?.for === 'media'}
            <TimelineWarn labels={isWarn.labels} behavior={isWarn.behavior}></TimelineWarn>
          {/if}

          <Images images={getViewImages(record.embeds[0])} blobs={getRecordImages(record?.value?.embed)} did={record.author?.did}></Images>
        </div>
      {/if}

      {#if AppBskyEmbedVideo.isView(record?.embeds[0])}
        <VideoFold>
          {#await import('$lib/components/post/EmbedVideo.svelte') then { default: EmbedVideo }}
            <EmbedVideo video={record.embeds[0]}></EmbedVideo>
          {/await}
        </VideoFold>
      {/if}

      {#if (AppBskyEmbedExternal.isView(record?.embeds[0]))}
        <EmbedExternal external={record.embeds[0].external} {_agent}></EmbedExternal>
      {/if}

      {#if (AppBskyEmbedRecord.isView(record?.embeds[0]))}
        {#if (AppBskyEmbedRecord.isViewBlocked(record?.embeds[0]?.record) || AppBskyEmbedRecord.isViewDetached(record?.embeds[0]?.record) || AppBskyEmbedRecord.isViewNotFound(record?.embeds[0]?.record))}

        {:else if ((AppBskyFeedDefs.isGeneratorView(record?.embeds[0]?.record)))}
          <FeedsItem {_agent} feed={record?.embeds[0]?.record} layout="embed"></FeedsItem>
        {:else if ((AppBskyGraphDefs.isStarterPackViewBasic(record?.embeds[0]?.record)))}
          <StarterPackEmbed {_agent} starterPackBasic={record?.embeds[0]?.record}></StarterPackEmbed>
        {:else if ((AppBskyGraphDefs.isListView(record?.embeds[0]?.record)))}
          <OfficialListItem {_agent} list={record?.embeds[0]?.record}></OfficialListItem>
        {:else}
          <EmbedRecord record={record.embeds[0].record} {_agent} isChild={true}></EmbedRecord>
        {/if}
      {/if}
    {/if}
  </div>

  <span class="timeline-external__icon">
    <svg xmlns="http://www.w3.org/2000/svg" width="28.705" height="25.467" viewBox="0 0 28.705 25.467">
      <path id="パス_3" data-name="パス 3"
            d="M-21.352-46.169H-9.525v6.82A26.369,26.369,0,0,1-16.777-20.7h-5.266A26.721,26.721,0,0,0-15.7-34.342h-5.655Zm16.273,0H6.662v6.82A26.079,26.079,0,0,1-.59-20.7H-5.77A25.477,25.477,0,0,0,.489-34.342H-5.079Z"
            transform="translate(22.043 46.169)" fill="var(--primary-color)"/>
    </svg>
  </span>

  {#if record.author}
    <a class="timeline-external-link" href="/profile/{record.author.handle}/post/{record.uri.split('/').slice(-1)[0]}" onclick={handlePostClick} aria-label="{$_('show_thread')}"></a>
  {/if}
</div>
{/if}

<style lang="postcss">
  .timeline-external {
      grid-template-columns: 1fr;
      padding: 16px 12px;

      &__content {
        --avatar-gap: 0;
        --avatar-size: 0;
      }
  }

  .timeline-external-heading {
      display: grid;
      grid-template-columns: 24px 1fr;
      gap: 8px;
      align-items: flex-start;
  }

  .embed-record-edited {
      margin-top: 4px;
      font-size: 12px;
      color: var(--text-color-3);
  }

  .timeline__meta {
      margin-top: 2px;
      margin-bottom: 0;
      padding-right: 0;
      min-width: 0;
      font-size: 13px;
  }
</style>