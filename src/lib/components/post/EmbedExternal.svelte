<script lang="ts">
  import {isDataSaving, settings} from "$lib/stores";
  import { getBluemotionUrl, getGiphyId, getSpotifyUri, getTwitterUrl, getYouTubeUrl, getTenorUrl, getKlipyUrl, getPollUrl } from "$lib/components/post/embedUtil";
  import EmbedTenor from "$lib/components/post/EmbedTenor.svelte";
  import EmbedKlipy from "$lib/components/post/EmbedKlipy.svelte";
  import EmbedX from "$lib/components/post/EmbedX.svelte";
  import EmbedPoll from "$lib/components/post/EmbedPoll.svelte";
  import GalleryVertical from "@lucide/svelte/icons/gallery-vertical";
  import RectangleHorizontalPlay from "@lucide/svelte/icons/rectangle-horizontal-play";
  import ImagePlay from "@lucide/svelte/icons/image-play";
  import { _ } from "tokimeki-i18n";
  import Image from "@lucide/svelte/icons/image";
  import EighthNotes from "@lucide/svelte/icons/eighth-notes";

  interface Props {
    external: any;
    _agent?: any;
  }

  let { external, _agent }: Props = $props();

  let isFold = $state($settings?.design.externalLayout === 'folding' || $isDataSaving);

  const pollInfo = getPollUrl(external.uri);

  const kind = $derived(
    getTwitterUrl(external.uri) && $settings?.embed?.x && $settings?.design.externalLayout !== 'compact' ? 'x'
    : getYouTubeUrl(external.uri) && $settings?.embed?.youtube ? 'youtube'
    : getSpotifyUri(external.uri) && $settings?.embed?.spotify ? 'spotify'
    : getBluemotionUrl(external.uri) && $settings?.embed?.bluemotion ? 'bluemotion'
    : getTenorUrl(external.uri) && $settings?.embed?.tenor ? 'tenor'
    : getKlipyUrl(external.uri) && $settings?.embed?.klipy ? 'klipy'
    : getGiphyId(external.uri) && $settings?.embed?.giphy ? 'giphy'
    : 'general');

  function unfold() {
    isFold = false;
  }
</script>

{#if pollInfo && _agent}
  <EmbedPoll {pollInfo} {_agent}></EmbedPoll>
{:else}

  {#if kind === 'x'}
    {#if !isFold}
      <div class="timeline-twitter-external">
        <EmbedX uri={getTwitterUrl(external.uri)}></EmbedX>
      </div>
    {/if}
  {:else}
    <div
      class="timeline-external timeline-external--{$settings?.design?.postsLayout} timeline-external--{$settings?.design?.externalLayout}"
      class:timeline-external--youtube={getYouTubeUrl(external.uri)}
      class:timeline-external--spotify={getSpotifyUri(external.uri)}
      class:timeline-external--gif={getGiphyId(external.uri) && $settings?.embed?.giphy}
      class:timeline-external--tenor={getTenorUrl(external.uri) && $settings?.embed?.tenor}
      class:timeline-external--klipy={getKlipyUrl(external.uri) && $settings?.embed?.klipy}
      class:timeline-external--fold={isFold}
    >
      {#if $settings?.design.externalLayout !== 'compact' && !isFold}
        {#if kind === 'youtube'}
          <div class="timeline-external__image">
            <iframe loading="lazy" class="youtube-iframe" width="560" height="315" src="https://www.youtube-nocookie.com/embed/{getYouTubeUrl(external.uri)}" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
          </div>
        {:else if kind === 'spotify'}
          <div class="timeline-external__image">
            <iframe loading="lazy" src="https://open.spotify.com/embed/{getSpotifyUri(external.uri)}" width="100%" height="152" frameBorder="0" allowfullscreen allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>
          </div>
        {:else if kind === 'bluemotion'}
          <div class="timeline-external__image">
            <div class="timeline-bluemotion-external">
              <iframe loading="lazy" src="https://www.bluemotion.app/embed{getBluemotionUrl(external.uri)}" title="Bluemotion video player" frameBorder="0"></iframe>
            </div>
          </div>
        {:else if kind === 'tenor'}
          <div class="timeline-external__image">
            <div class="timeline-tenor-external">
              <EmbedTenor tenor={getTenorUrl(external.uri)}></EmbedTenor>
            </div>
          </div>
        {:else if kind === 'klipy'}
          <div class="timeline-external__image">
            <div class="timeline-klipy-external">
              <EmbedKlipy klipy={getKlipyUrl(external.uri)}></EmbedKlipy>
            </div>
          </div>
        {:else if kind === 'giphy'}
          <div class="timeline-external__image">
            <div class="timeline-giphy-external">
              <a href={external.uri} target="_blank" rel="noopener nofollow noreferrer">
                <img loading="lazy" src="https://i.giphy.com/media/{getGiphyId(external.uri)}/200.webp" alt="">
              </a>

              <div class="timeline-giphy-external__logo">
                <a href="https://giphy.com/" target="_blank" rel="nofollow">
                  <img src="/giphy-logo.png" alt="Powered by GIPHY">
                </a>
              </div>
            </div>
          </div>
        {:else}
          {#if (external.thumb)}
            <div class="timeline-external__image">
              <img loading="lazy" decoding="async" src="{external.thumb}" alt="">
            </div>
          {/if}
        {/if}
      {/if}

      {#if (kind !== 'giphy' && kind !== 'klipy' && kind !== 'tenor') || isFold}
        <div class="timeline-external__content">
          <p class="timeline-external__title"><a href="{external.uri}" target="_blank" rel="noopener nofollow noreferrer">{external.title || external.uri}</a>
          </p>

          {#if (external.description)}
            <p class="timeline-external__description">{external.description}</p>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if isFold && !(kind === 'general' && !external.thumb)}
    <button class="unfold-button" onclick={unfold}>
      {#if kind === 'general'}
        <Image size={20} />
        {$_('show_embed_thumb')}
      {:else if kind === 'giphy' || kind === 'klipy' || kind === 'tenor'}
        <ImagePlay size={20} />
        {$_('show_embed_gif')}
      {:else if kind === 'bluemotion' || kind === 'youtube'}
        <RectangleHorizontalPlay size={20} />
        {$_('show_embed_player')}
      {:else if kind === 'spotify'}
        <EighthNotes size={20} />
        {$_('show_embed_player')}
      {:else if kind === 'x'}
        <GalleryVertical size={20} />
        {$_('embed_x')}
      {/if}
    </button>
  {/if}
{/if}

<style lang="postcss">
  .timeline-bluemotion-external {
      position: relative;
      height: 100%;
      z-index: 1;

      iframe {
          width: 100%;
          height: 100%;
      }
  }

  .timeline-giphy-external {
      position: relative;
      height: 100%;
      z-index: 1;

      &__logo {
          position: absolute;
          top: 4px;
          left: 4px;
          opacity: .5;

          a {
              display: block;
              width: 90px;
              height: auto;
          }
      }
  }

  .timeline-klipy-external {
      position: relative;
      height: 100%;
      z-index: 1;
  }

  .timeline-external--gif,
  .timeline-external--tenor,
  .timeline-external--klipy {
    overflow: hidden;

    &:not(.timeline-external--fold) {
      padding: 0;
    }
  }

  .youtube-iframe {
    width: 100%;
    height: 100%;
  }

  .unfold-button {
    border: 1px solid var(--border-color-1);
    border-radius: 4px;
    margin-top: 16px;
    padding: 0 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    gap: 8px;
    color: var(--text-color-3);
    position: relative;
    z-index: 1;
    transition: background-color 0.2s ease-in-out, color 0.2s ease-in-out;

    &:hover {
      background-color: var(--state-hover, var(--bg-color-2));
      color: var(--primary-color);
    }
  }
</style>
