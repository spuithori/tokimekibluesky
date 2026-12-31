<script lang="ts">
  import {agents, settings} from "$lib/stores";
  import {_} from "tokimeki-i18n";
  import {isFeedByUri} from "$lib/util";
  import { AppBskyEmbedExternal, AppBskyEmbedImages, AppBskyEmbedRecord, AppBskyEmbedRecordWithMedia } from "$lib/atproto-guards";
  import { RichText } from "$lib/atproto-richtext";
  import Tiptap from "$lib/components/editor/Tiptap.svelte";
  import ThreadMembersList from "$lib/components/publish/ThreadMembersList.svelte";
  import AvatarAgentsSelector from "$lib/components/acp/AvatarAgentsSelector.svelte";
  import ImageUpload from "$lib/components/editor/ImageUpload.svelte";
  import FeedsItem from "$lib/components/feeds/FeedsItem.svelte";
  import ThreadGateLabel from "$lib/components/publish/ThreadGateLabel.svelte";
  import CirclePlus from '@lucide/svelte/icons/circle-plus';
  import Globe from '@lucide/svelte/icons/globe';
  import X from '@lucide/svelte/icons/x';
  import { toast } from "svelte-sonner";
  import { compressForPreview, blobToDataUrl } from '$lib/imageCompressor/compressor';
  import {onMount, untrack} from "svelte";
  import AltModal from "$lib/components/alt/AltModal.svelte";
  import {acceptedImageType} from "$lib/components/editor/imageUploadUtil";
  import {MAX_GALLERY_IMAGES} from "$lib/components/post/embedImages";
  import {languageMap} from "$lib/langs/languageMap";
  import LangSelectorModal from "$lib/components/publish/LangSelectorModal.svelte";
  import PostGateLabel from "$lib/components/publish/PostGateLabel.svelte";
  import {getTenorUrl, getKlipyUrl} from "$lib/components/post/embedUtil";
  import EmbedTenor from "$lib/components/post/EmbedTenor.svelte";
  import EmbedKlipy from "$lib/components/post/EmbedKlipy.svelte";
  import ThreadGateModal from "$lib/components/publish/ThreadGateModal.svelte";
  import WhisperModal from "$lib/components/publish/WhisperModal.svelte";
  import WhisperLabel from "$lib/components/publish/WhisperLabel.svelte";
  import PollModal from "$lib/components/publish/PollModal.svelte";
  import PollLabel from "$lib/components/publish/PollLabel.svelte";
  import Menu from "$lib/components/ui/Menu.svelte";
  import {getPostState} from "$lib/classes/postState.svelte";
  import LoadingSpinner from "$lib/components/ui/LoadingSpinner.svelte";
  import EmbedRecord from "$lib/components/post/EmbedRecord.svelte";
  import {useDebounce, watch} from "runed";
  import Notice from "$lib/components/ui/Notice.svelte";
  import SelfLabelLabel from "$lib/components/publish/SelfLabelLabel.svelte";
  import {bskyUrlToAtUri, isBskyPostUrl} from "$lib/components/editor/postUtil";
  import { PUBLIC_THREAD_SPLIT_API_SERVER } from '$env/static/public';
  import { CHOTTO_TEXT_MAX_BYTES, CHOTTO_TITLE_INPUT_MAX, autoTitle, utf8Length } from '$lib/chotto/chotto';
  import Pencil from '@lucide/svelte/icons/pencil';
  import ImageUploadItem from "$lib/components/editor/ImageUploadItem.svelte";
  import { ImageEditor } from 'tokimeki-image-editor';
  import EmbedExternal from "$lib/components/post/EmbedExternal.svelte";
  import {publishState} from "$lib/classes/publishState.svelte";
  import {agentForDid, editTimeRemaining, formatEditRemaining} from "$lib/postEdit";
  import {editClock} from "$lib/components/post/editClock";

  interface Props {
    index: number;
    _agent: any;
    editor: any;
    isEnabled: any;
    isLongPost?: boolean;
  }

  let {
    index,
    _agent = $bindable(),
    editor = $bindable(),
    isEnabled = $bindable(),
    isLongPost = $bindable(false),
    onadd,
    onpublish,
    submitArea,
  }: Props = $props();

    const postState = getPostState();
    const post = postState.getPost(index);
    const edit = post.edit;
    const editAgent = edit ? agentForDid($agents, edit.did) : undefined;
    const editInitialAlts = edit ? edit.images.map(image => image.alt) : [];
    const editEmbed = edit?.embed;
    const editMedia = AppBskyEmbedRecordWithMedia.isView(editEmbed) ? editEmbed?.media : editEmbed;
    const editQuote = AppBskyEmbedRecord.isView(editEmbed) && AppBskyEmbedRecord.isViewRecord(editEmbed?.record)
      ? editEmbed?.record
      : AppBskyEmbedRecordWithMedia.isView(editEmbed) && AppBskyEmbedRecord.isViewRecord(editEmbed?.record?.record)
        ? editEmbed?.record.record
        : undefined;
    const editExternal = AppBskyEmbedExternal.isView(editMedia) ? editMedia.external : undefined;

    let publishContentLength = $derived(new RichText({text: post.text}).graphemeLength);
    let isEmpty = $derived(!post.text && !post.images.length && !post.embedExternal && !edit?.record.embed);
    let canLongPost = $derived(
      !edit &&
      postState.posts?.length === 1 &&
      !post.replyRef &&
      !post.poll &&
      !post.whisper &&
      !post.video
    );
    let longPost = $derived(publishContentLength > 300 && canLongPost);
    let isOverLimit = $derived(longPost ? utf8Length(post.text) > CHOTTO_TEXT_MAX_BYTES : publishContentLength > 300);
    let isProcessed = $state(false);
    let isAccountSelectDisabled = false;
    let links: string[] = $state([]);
    let  filteredLinks = $derived(links.filter(link => {
        const isBskyPost = isBskyPostUrl(link);
        return isBskyPost ? !post.quotePost : !post.embedExternal;
    }));
    let isAltModalOpen = $state(false);
    let isLinkCardAdding = $state(false);
    let imageUploadEl = $state();
    let isDragover = $state(0);
    let isLangSelectorOpen = $state(false);
    let isThreadGateOpen = $state(false);
    let isSelfLabelingMenuOpen = $state(false);
    let isWhisperModalOpen = $state(false);
    let isPollModalOpen = $state(false);
    let isKakizomeOpen = $state(false);
    let altFocusPulse = $state();
    let isThreadSplitting = $state(false);

    let canWhisper = $derived(
      postState.posts.length === 1 &&
      !post.replyRef &&
      !post.quotePost?.uri &&
      !post.video
    );

    let canPoll = $derived(
      postState.posts.length === 1 &&
      !post.video &&
      !post.images.length
    );

    let hasPollWithMedia = $derived(
      !!post.poll && (post.images.length > 0 || !!post.video)
    );

    let editRemaining = $derived(edit ? editTimeRemaining(edit.indexedAt, editClock.now) : 0);
    let isEditUnchanged = $derived.by(() => {
      if (!edit) {
        return false;
      }
      const langs = Array.isArray(post.lang) ? post.lang : (edit.record.langs ?? []);
      return post.text === edit.record.text
        && langs.join(',') === (edit.record.langs ?? []).join(',')
        && edit.images.every((image, i) => image.alt === editInitialAlts[i])
        && post.selfLabels.every(label => edit.lockedLabels.includes(label.val));
    });

    let isAltTextRequired = $derived.by(() => {
      if (!$settings?.general?.requireInputAltText) {
        return false;
      }

      if (postState.posts.some(post => post.images.some(image => !image.alt))) {
        return true;
      }

      return false;
    });

    $effect(() => {
        if (_agent) {
            untrack(() => handleAgentSelect(_agent));
        }
    });

    const linkDebounce = useDebounce(
      () => {
        detectRichText(post.text)
          .then(result => {
            links = [];

            if (result.facets) {
              result.facets.forEach(facet => {
                if (facet.features && facet.features[0]['$type'] === 'app.bsky.richtext.facet#link' && !links.includes(facet.features[0].uri)) {
                  links.push(facet.features[0].uri);
                }
              })
            }
          });
      },
      200
    );
    watch(() => post.text, linkDebounce);

    type BeforeUploadImage = {
        image: Blob | File,
        alt: string,
        id: string,
    }

    let embed: AppBskyEmbedImages.Main | AppBskyEmbedRecord.Main | AppBskyEmbedRecordWithMedia.Main | AppBskyEmbedExternal.Main | undefined;

    $effect(() => {
        isLongPost = longPost;
        isEnabled = isEmpty || isOverLimit || isProcessed || isLinkCardAdding || isAltTextRequired || hasPollWithMedia || (!!edit && (editRemaining === 0 || isEditUnchanged));
    });

    if (!post.selfLabels) {
      post.selfLabels = [];
    }

    async function addLinkCard(uri: string) {
        isLinkCardAdding = true;

        try {
            const lang = $settings.general?.userLanguage ? $settings.general?.userLanguage : 'en-US';
            const res = await fetch('https://tokimeki-api.vercel.app/api/ogp?url=' + encodeURIComponent(uri) + '&lang=' + lang);
            if (!res.ok) {
                throw new Error(`OGP ${res.status}`);
            }
            const data = await res.json();

            post.embedExternal = {
                $type: 'app.bsky.embed.external',
                external: {
                    uri: uri,
                    title: data.title || '',
                    description: data.description || '',
                }
            }

            if (data.imageBase64) {
                post.externalImageBlob = data.imageBase64;
            } else {
                post.externalImageBlob = '';
            }

            isLinkCardAdding = false;
        } catch (e) {
            console.error(e);
            toast.error($_('link_card_fetch_failed'));
            isLinkCardAdding = false;
        }
    }

    async function addQuoteFromLink(uri: string) {
        isLinkCardAdding = true;

        try {
            const [, , actor, collection, rkey] = bskyUrlToAtUri(uri)!.split('/');
            const did = actor.startsWith('did:') ? actor : await _agent.resolveHandle(actor);
            const data = await _agent.xrpc.get('app.bsky.feed.getPosts', {uris: [`at://${did}/${collection}/${rkey}`]});
            const _post = data?.posts?.[0];

            if (_post?.viewer?.embeddingDisabled) {
                toast.error('この投稿は引用禁止設定になっています。');
                isLinkCardAdding = false;
                return false;
            }

            if (_post) {
                post.quotePost = _post;
            }
        } catch (e) {
            toast.error('Error!' + e);
        }

        isLinkCardAdding = false;
    }

    async function addGifLinkCard(gif) {
        if (!gif) {
            return false;
        }

        try {
            isLinkCardAdding = true;

            const res = await fetch(gif.url);
            const blob = await res.blob();
            post.externalImageBlob = await blobToDataUrl(blob);
            post.embedExternal = {
                $type: 'app.bsky.embed.external',
                external: {
                    uri: gif.url,
                    title: gif.title || '',
                    description: 'GIF by KLIPY.',
                }
            }

            isLinkCardAdding = false;
        } catch (e) {
            console.error(e);
            toast.error('Error!');
            isLinkCardAdding = false;
        }
    }

    async function handleAgentSelect(agent = _agent) {
        if (agent) {
            _agent = agent;
        }

        if (!_agent) {
            return;
        }

        post.owner = _agent.did();
    }

    async function detectRichText(text: string) {
        const rt = new RichText({text: text});
        await rt.detectFacets((handle: string) => _agent.resolveHandle(handle));

        return rt;
    }

    function uploadContextOpen() {
        imageUploadEl.open();
    }

    function openKakizome() {
        isKakizomeOpen = true;
    }

    async function handleKakizomeComplete(dataUrl: string, blobObj: {blob: Blob, width: number, height: number}) {
        const compressed = await compressForPreview(blobObj.blob);
        const base64 = await blobToDataUrl(compressed);

        const newImage = {
            id: crypto.randomUUID(),
            alt: '',
            file: blobObj.blob,
            base64: base64,
            isGif: false,
            width: blobObj.width,
            height: blobObj.height,
        };
        post.video = undefined;
        post.images = [...post.images, newImage];

        const hashtag = '#TOKIMEKI書き初め';
        if (!post.text.includes(hashtag)) {
            const separator = post.text.length > 0 ? '\n' : '';
            post.text = post.text + separator + hashtag;
            editor.setContent(post.text);
        }

        isKakizomeOpen = false;
        editor.focus();
    }

    function handleKakizomeCancel() {
        isKakizomeOpen = false;
        editor.focus();
    }

    async function handlePaste(e) {
        const itemsList = e.clipboardData.items;
        await uploadImageFromFileList(itemsList);
    }

    async function handleDrop(e) {
        e.preventDefault();
        isDragover = 0;
        const itemsList = e.dataTransfer.items;
        await uploadImageFromFileList(itemsList);
    }

    async function uploadImageFromFileList(itemsList: FileList) {
        isProcessed = true;
        const items = Array.from(itemsList).slice(0, MAX_GALLERY_IMAGES);
        let promises = [];

        for (const item of items) {
            if (acceptedImageType.includes(item.type)) {
                promises = [...promises, imageUploadEl.applyImageFromFile(item.getAsFile())]
            }
        }

        if (promises.length) {
          post.images = [...post.images, ...await Promise.all(promises)];
        }

        isProcessed = false;
    }

    function handleDragover(e) {
        e.preventDefault();
        isDragover = isDragover + 1;
    }

    function handleDragleave(e) {
        e.preventDefault();
        isDragover = isDragover - 1;
    }

    function handleAltClose(images: BeforeUploadImage[]) {
        if (!edit) {
          post.images = images;
        }
        isAltModalOpen = false;
        editor.focus();
    }

    onMount(() => {
        links = [];
        editor.setContent(post.json || post.text);
        post.owner = _agent?.did();

        return postState.provideEditor(() => {
            if (postState.getPost(index) === post) {
                editor.setContent(post.json || post.text);
            }
        });
    })

    function addThread() {
        if (!post.text && !post.images.length && !post.embedExternal) {
            return false;
        }

        onadd(post);
    }

  const selfLabelsChoices = [
      {
          name: $_('labeling_sexual'),
          val: 'sexual',
      },
      {
          name: $_('labeling_nudity'),
          val: 'nudity',
      },
      {
          name: $_('labeling_porn'),
          val: 'porn',
      },
      {
          name: $_('labeling_graphic-media'),
          val: 'graphic-media',
      },
  ];

  function setSelfLabel(index) {
      post.selfLabels = [
          {
              val: selfLabelsChoices[index].val,
          }
      ];
      isSelfLabelingMenuOpen = false;
  }

  function clearSelfLabels() {
      post.selfLabels = [];
      isSelfLabelingMenuOpen = false;
  }

  function handleAltClick(id: string | number) {
    altFocusPulse = id;
    isAltModalOpen = true;
  }

  async function handleThreadSplit() {
    if (!post.text || isThreadSplitting) return;

    isThreadSplitting = true;

    try {
      const lang = Array.isArray(post.lang) ? post.lang[0] : ($settings.general?.userLanguage || 'ja');
      const res = await fetch(PUBLIC_THREAD_SPLIT_API_SERVER, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: post.text,
          maxLength: 280,
          language: lang,
        }),
      });

      if (!res.ok) {
        throw new Error('API request failed');
      }

      const data = await res.json();

      if (data.posts && Array.isArray(data.posts) && data.posts.length > 1) {
        postState.splitIntoThreads(data.posts);
      } else {
        toast.error($_('thread_split_error'));
      }
    } catch (e) {
      console.error('Thread split error:', e);
      toast.error($_('thread_split_error'));
    } finally {
      isThreadSplitting = false;
    }
  }
</script>

<svelte:document onpaste={handlePaste} />

<div class="publish-form"
     class:publish-form--dragover={isDragover}
     class:publish-form--fit={!$settings.design?.mobilePostLayoutTop}
     ondragover={(e) => {e.preventDefault()}}
     ondrop={handleDrop}
     ondragenter={handleDragover}
     ondragleave={handleDragleave}
>
  <Tiptap
          bind:text={post.text}
          bind:json={post.json}
          bind:this={editor}
          {onpublish}
          onupload={edit ? undefined : uploadContextOpen}
          onpickgif={edit ? undefined : addGifLinkCard}
          onthreadsplit={edit ? undefined : handleThreadSplit}
          {longPost}
          {_agent}
          {isEnabled}
          {isThreadSplitting}
          {submitArea}
          {publishContentLength}
          canPoll={canPoll && !edit}
          hasPoll={!!post.poll}
          onpollclick={() => {isPollModalOpen = true}}
  >
    {#snippet top()}
      {#if edit}
        <div class="publish-edit-heading">
          <Pencil size="16" color="var(--text-color-2)"></Pencil>
          <span class="publish-edit-heading__title">{$_('post_edit_title')}</span>
          <span class="publish-edit-heading__remaining" class:publish-edit-heading__remaining--ending={editRemaining <= 10_000}>{formatEditRemaining(editRemaining)}</span>
          <button class="publish-edit-heading__stop" onclick={() => {postState.clearPosts()}} aria-label={$_('post_edit_stop')}>
            <X size="18" color="var(--text-color-2)"></X>
          </button>
        </div>
      {/if}

      {#if longPost}
        <div class="chotto-title">
          <input
            class="chotto-title__input"
            type="text"
            bind:value={post.chottoTitle}
            maxlength={CHOTTO_TITLE_INPUT_MAX}
            placeholder={autoTitle(post.text) || $_('chotto_title')}
            aria-label={$_('chotto_title')}
          >
        </div>
      {/if}

      {#if (post.replyRef && typeof post.replyRef !== 'string')}
        <div class="publish-quote publish-quote--reply">
          <button class="publish-quote__delete" onclick={() => {post.replyRef = undefined}}>
            <X color="#fff" size="18"></X>
          </button>

          <div class="timeline-external timeline-external--record timeline-external--record-publish">
            <div class="timeline-external__image timeline-external__image--round">
              {#if (post.replyRef.data.parent.author.avatar)}
                <img src="{post.replyRef.data.parent.author.avatar}" alt="">
              {/if}
            </div>

            <div class="timeline-external__content">
              <div class="timeline__meta timeline__meta--member">
                <p class="timeline__user">{post.replyRef.data.parent.author.displayName || post.replyRef.data.parent.author.handle}</p>
                {#if (post.replyRef.data.parent.author.pronouns)}
                  <small class="timeline__pronouns timeline__pronouns--reply">
                    {post.replyRef.data.parent.author.pronouns}
                  </small>
                {/if}

                <ThreadMembersList uri={post.replyRef.data.parent.uri} {_agent}></ThreadMembersList>
              </div>

              <p class="timeline-external__description">
                {post.replyRef.data.parent.record.text}
              </p>
            </div>
          </div>
        </div>
      {/if}
    {/snippet}

    {#snippet avatar()}
      <div class="publish-form-agents-selector">
        <AvatarAgentsSelector
                _agent={editAgent ?? _agent}
                isDisabled={isAccountSelectDisabled || !!edit}
                onselect={handleAgentSelect}
                style={'publish'}
        ></AvatarAgentsSelector>

        {#if (!post.replyRef && !edit)}
          <button class="add-thread-button" disabled={isEnabled} onclick={addThread} aria-label="{$_('post_add_thread')}">
            <CirclePlus size="20"></CirclePlus>
          </button>
        {/if}
      </div>
    {/snippet}

    {#snippet normal()}
      {#if edit}
        <div class="publish-upload">
          {#if edit.images.length || edit.videoThumb}
            <div class="publish-edit-media"
                 class:publish-edit-media--1item={edit.images.length + (edit.videoThumb ? 1 : 0) === 1}
                 class:publish-edit-media--bottom={publishState.layout === 'bottom'}
            >
              {#each edit.images as image (image.id)}
                <ImageUploadItem {image} onaltclick={handleAltClick}></ImageUploadItem>
              {/each}

              {#if edit.videoThumb}
                <ImageUploadItem image={{id: 'video', base64: edit.videoThumb}}></ImageUploadItem>
              {/if}
            </div>
          {/if}

          {#if editQuote}
            <EmbedRecord _agent={editAgent ?? _agent} record={editQuote} isChild={true}></EmbedRecord>
          {/if}

          {#if editExternal}
            <EmbedExternal external={editExternal} _agent={editAgent ?? _agent}></EmbedExternal>
          {/if}

          <div class="publish-tags">
            {@render langButton()}

            {#if edit.lockedLabels.length}
              <SelfLabelLabel labels={post.selfLabels}></SelfLabelLabel>
            {:else if edit.canLabel}
              {@render selfLabelMenu()}
            {/if}
          </div>

          {#if editRemaining === 0}
            <Notice text={$_('post_edit_error_expired')}></Notice>
          {/if}
        </div>
      {:else}
      <div class="publish-upload">
        <ImageUpload
          bind:this={imageUploadEl}
          bind:images={post.images}
          bind:video={post.video}
          onpreparestart={() => {isProcessed = true}}
          onprepareend={() => {isProcessed = false}}
          onaltclick={handleAltClick}
        ></ImageUpload>

        {#if post.quotePost?.uri}
          <div class="publish-quote">
            <button class="publish-quote__delete" onclick={() => {post.quotePost = undefined}}>
              <X color="#fff" size="18"></X>
            </button>

            {#if (isFeedByUri(post.quotePost.uri))}
              <FeedsItem {_agent} feed={post.quotePost} layout="publish"></FeedsItem>
            {:else}
              <EmbedRecord {_agent} record={post.quotePost} isPublish={true} isChild={true}></EmbedRecord>
            {/if}
          </div>
        {/if}

        {#if (post.embedExternal && !post.images.length)}
          <div class="publish-quote publish-quote--external">
            <button class="publish-quote__delete" onclick={() => {post.embedExternal = undefined; post.externalImageBlob = ''}}>
              <X color="#fff" size="18"></X>
            </button>

            {#if getTenorUrl(post.embedExternal.external.uri) && $settings?.embed?.tenor}
              <div class="publish-tenor-external" class:publish-tenor-external--bottom={$settings.design?.publishPosition === 'bottom'}>
                <EmbedTenor tenor={getTenorUrl(post.embedExternal.external.uri)}></EmbedTenor>
              </div>
            {:else if getKlipyUrl(post.embedExternal.external.uri) && $settings?.embed?.klipy}
              <div class="publish-tenor-external" class:publish-tenor-external--bottom={$settings.design?.publishPosition === 'bottom'}>
                <EmbedKlipy klipy={getKlipyUrl(post.embedExternal.external.uri)}></EmbedKlipy>
              </div>
            {:else}
              <div class="timeline-external timeline-external--record">
                <div class="timeline-external__image">
                  {#if (post.externalImageBlob)}
                    <img src="{post.externalImageBlob}" alt="">
                  {/if}
                </div>

                <div class="timeline-external__content">
                  <p class="timeline-external__title"><a href="{post.embedExternal.external.uri}" target="_blank" rel="noopener nofollow noreferrer">{post.embedExternal.external.title}</a></p>
                  <p class="timeline-external__description">{post.embedExternal.external.description}</p>
                  <p class="timeline-external__url">{post.embedExternal.external.uri}</p>
                </div>
              </div>
            {/if}
          </div>
        {/if}

        {#if filteredLinks.length && !post.images.length}
          <div class="link-card-registerer">
            {#each filteredLinks as link}
              {@const isBskyPost = isBskyPostUrl(link)}
              {@const label = isBskyPost ? $_('quote') : $_('link_card_embed')}
              {@const handler = isBskyPost ? () => addQuoteFromLink(link) : () => addLinkCard(link)}

              <button
                disabled={isLinkCardAdding}
                class="link-card-registerer-button"
                onclick={handler}
              >
                {label}: {link}
                {#if isLinkCardAdding}
                  <div class="link-card-registerer-button__spinner">
                    <LoadingSpinner padding={0} size={16}></LoadingSpinner>
                  </div>
                {/if}
              </button>
            {/each}
          </div>
        {/if}

        <div class="publish-tags">
          <button class="kakizome-button" onclick={openKakizome}>🎍 {$_('kakizome')}</button>

          {@render langButton()}

          <div class="thread-gate-label-list" role="button" onclick={() => {isThreadGateOpen = !isThreadGateOpen}}>
            {#if (!post.replyRef)}
              <ThreadGateLabel {post}></ThreadGateLabel>
            {/if}

            {#if (post.postGate === false)}
              <PostGateLabel></PostGateLabel>
            {/if}
          </div>

          {#if canWhisper}
            <button class="whisper-toggle" onclick={() => {isWhisperModalOpen = true}}>
              <WhisperLabel duration={post.whisper}></WhisperLabel>
            </button>
          {/if}

          {#if post.poll}
            <PollLabel poll={post.poll} onclick={() => {isPollModalOpen = true}}></PollLabel>
          {/if}

          {#if (post.images.length || post?.embedExternal)}
            {@render selfLabelMenu()}
          {/if}
        </div>

        {#if (isAltTextRequired)}
          <Notice text={$_('alt_text_missing')}></Notice>
        {/if}

        {#if hasPollWithMedia}
          <Notice text={$_('poll_media_conflict')}></Notice>
        {/if}
      </div>
      {/if}
    {/snippet}
  </Tiptap>
</div>

{#snippet langButton()}
  <button class="publish-lang" onclick={() => {isLangSelectorOpen = !isLangSelectorOpen}}>
    {#if (post.lang !== 'auto' && Array.isArray(post.lang) && post.lang.length)}
      {#each post.lang as lang (lang)}
        <span class="lang-label"><Globe size="16" color="var(--publish-tool-button-color)"></Globe> {$_(languageMap.get(lang)?.name)}</span>
      {/each}
    {:else}
      <span class="lang-label"><Globe size="16" color="var(--publish-tool-button-color)"></Globe> {$_('lang_selector_auto')}</span>
    {/if}
  </button>
{/snippet}

{#snippet selfLabelMenu()}
  <Menu bind:isMenuOpen={isSelfLabelingMenuOpen} buttonClassName="publish-form-moderation-button">
    {#snippet ref()}
      <SelfLabelLabel labels={post.selfLabels}></SelfLabelLabel>
    {/snippet}

    {#snippet content()}
      <ul  class="timeline-menu-list">
        {#each selfLabelsChoices as choice, index (choice.val)}
          <li class="timeline-menu-list__item">
            <button class="timeline-menu-list__button" class:timeline-menu-list__button--active={post.selfLabels.some(label => label.val === choice.val)} onclick={() => setSelfLabel(index)}>{choice.name}</button>
          </li>
        {/each}

        {#if (post.selfLabels.length)}
          <li class="timeline-menu-list__item">
            <button class="timeline-menu-list__button text-danger" onclick={clearSelfLabels}>{$_('selflabels_remove')}</button>
          </li>
        {/if}
      </ul>
    {/snippet}
  </Menu>
{/snippet}

{#if isKakizomeOpen}
  <div class="kakizome-overlay">
    <ImageEditor
      initialImage={$settings?.general?.userLanguage === 'ko' ? '/kakizome-2027-ko.webp' : '/kakizome-2027.webp'}
      initialMode="annotate"
      initialTool="brush"
      initialStrokeWidth={70}
      initialColor="#000000"
      width={1200}
      height={700}
      isStandalone={false}
      onComplete={handleKakizomeComplete}
      onCancel={handleKakizomeCancel}
    ></ImageEditor>
  </div>
{/if}

{#if (isLangSelectorOpen)}
  <LangSelectorModal onclose={() => {isLangSelectorOpen = false}} {post} persist={!edit}></LangSelectorModal>
{/if}

{#if (isAltModalOpen)}
  <AltModal images={edit ? edit.images : post.images} close={handleAltClose} {altFocusPulse}></AltModal>
{/if}

{#if (isThreadGateOpen)}
  <ThreadGateModal onclose={() => {isThreadGateOpen = false}} {_agent} {post}></ThreadGateModal>
{/if}

{#if (isWhisperModalOpen)}
  <WhisperModal
    {_agent}
    onclose={() => {isWhisperModalOpen = false}}
    onsubmit={(duration) => {
      post.whisper = duration;
    }}
    currentDuration={post.whisper}
  ></WhisperModal>
{/if}

{#if (isPollModalOpen)}
  <PollModal
    poll={post.poll}
    onclose={() => {isPollModalOpen = false}}
    onsave={(poll) => {
      post.poll = poll;
      isPollModalOpen = false;
    }}
  ></PollModal>
{/if}

<style lang="postcss">
  .kakizome-overlay {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    place-items: center;
    background-color: #1a1a1af2;
    backdrop-filter: blur(10px);
  }
  .add-thread-button {
      height: 40px;
      width: 40px;
      color: var(--text-color-2);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 24px;
      position: relative;

      &::before {
          content: '';
          display: block;
          position: absolute;
          left: 0;
          right: 0;
          margin: auto;
          height: 24px;
          width: 2px;
          background-color: currentColor;
          bottom: calc(100% - 4px);
      }
      
      &:disabled {
          cursor: not-allowed;
          color: var(--border-color-1);
      }
  }

  .link-card-registerer {
      display: flex;
      flex-direction: column;
      gap: 8px;
  }

  .link-card-registerer-button {
      border: 1px solid var(--border-color-1);
      padding: 6px 26px 6px 10px;
      font-size: 14px;
      border-radius: var(--radius-control, 6px);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
      position: relative;
      z-index: 11;
      text-align: left;
      color: var(--text-color-1);
      background-color: var(--bg-color-1);

      &:disabled {
          color: var(--text-color-3);
      }

      &__spinner {
          position: absolute;
          right: 4px;
          top: 0;
          bottom: 0;
          display: grid;
          place-content: center;
      }
  }

  .publish-upload {
      padding: 0 12px;
  }

  .publish-quote {
      position: relative;

      &--reply {
          padding: 16px 16px 0;

          .publish-quote__delete {
              top: 8px;
              right: 8px;
          }
      }

      &__delete {
          width: 28px;
          height: 28px;
          border-radius: var(--radius-round, 50%);
          background-color: rgba(0, 0, 0, .5);
          display: grid;
          place-content: center;
          position: absolute;
          right: 8px;
          top: 8px;
          z-index: 12;
      }
  }

  .publish-form {
      &--fit {
          @media (max-width: 767px) {
              .add-thread-button {
                  order: 1;
              }
          }
      }
  }

  .publish-lang {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      color: var(--text-color-1);
      font-size: 14px;
  }

  .thread-gate-label-list {
      cursor: pointer;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      width: fit-content;
  }

  .lang-label {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 13px;
      padding: 4px 8px;
      background: var(--publish-tag-bg-color, var(--bg-color-2));
      color: var(--text-color-2);
      font-weight: bold;
      border-radius: var(--radius-control, var(--border-radius-2));
      height: 30px;
  }

  .publish-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      margin: 8px 0;
  }

  .kakizome-button {
      background: linear-gradient(135deg, #e74c3c, #c0392b);
      color: #fff;
      padding: 4px 12px;
      border-radius: var(--radius-control, var(--border-radius-2));
      font-size: 13px;
      font-weight: bold;
      display: flex;
      align-items: center;
      gap: 4px;
  }

  .whisper-toggle {
      display: flex;
      align-items: center;
      cursor: pointer;

      &:hover {
          opacity: 0.8;
      }
  }

  .publish-quote--reply {
      .timeline-external__description {
          -webkit-line-clamp: none;
      }
  }

  .publish-edit-heading {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 12px 16px 0;
      font-size: 14px;
      color: var(--text-color-2);

      &__title {
          font-weight: bold;
      }

      &__remaining {
          font-variant-numeric: tabular-nums;
          color: var(--text-color-3);

          &--ending {
              color: var(--danger-color);
          }
      }

      &__stop {
          margin-left: auto;
          width: 28px;
          height: 28px;
          display: grid;
          place-content: center;
          border-radius: var(--radius-round, 50%);

          &:hover {
              background-color: var(--bg-color-2);
          }
      }
  }

  .publish-edit-media {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;

      &--1item {
          grid-template-columns: 1fr;

          @media (max-width: 767px) {
              grid-template-columns: repeat(2, 1fr);
          }
      }

      &--bottom {
          grid-template-columns: repeat(4, 1fr);

          @media (max-width: 767px) {
              grid-template-columns: repeat(2, 1fr);
          }
      }
  }

  .chotto-title {
      padding: 12px 16px 0;

      &__input {
          width: 100%;
          height: 40px;
          padding: 0 12px;
          border-radius: var(--radius-control, var(--border-radius-2));
          background-color: var(--bg-color-2);
          color: var(--text-color-1);
          font-size: 16px;
          font-weight: bold;
          outline: none;

          &::placeholder {
              color: var(--text-color-3);
          }

          &:focus-visible {
              box-shadow: 0 0 0 2px var(--primary-color);
          }
      }
  }
</style>
