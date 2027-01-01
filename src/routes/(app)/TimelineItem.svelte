<script lang="ts">
  import {_} from 'tokimeki-i18n'
  import {getContext} from 'svelte';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Languages from '@lucide/svelte/icons/languages';
  import Copy from '@lucide/svelte/icons/copy';
  import Download from '@lucide/svelte/icons/download';
  import AtSign from '@lucide/svelte/icons/at-sign';
  import List from '@lucide/svelte/icons/list';
  import Flag from '@lucide/svelte/icons/flag';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Rss from '@lucide/svelte/icons/rss';
  import Pin from '@lucide/svelte/icons/pin';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Sticker from '@lucide/svelte/icons/sticker';
  import Repeat2 from '@lucide/svelte/icons/repeat-2';
  import Reply from '@lucide/svelte/icons/reply';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import ShieldBan from '@lucide/svelte/icons/shield-ban';
  import BellOff from '@lucide/svelte/icons/bell-off';
  import Bell from '@lucide/svelte/icons/bell';
  import { agent, settings, reportModal, listAddModal, agents, bluefeedAddModal, pulseDetach, agentDidsSet } from '$lib/stores';
  import { muteListsState } from '$lib/classes/muteListsState.svelte';
  import { AppBskyEmbedRecord, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo, AppBskyFeedDefs } from '$lib/atproto-guards'
  import { hasGalleryImages } from '$lib/components/post/embedImages'
  import { carouselDragState } from '$lib/classes/carouselDragState'
  import { toast } from "svelte-sonner";
  import ProfileCardWrapper from "./ProfileCardWrapper.svelte";
  import Menu from "$lib/components/ui/Menu.svelte";
  import {createThreadOpener} from "$lib/components/thread/threadNav";
  import {profileHintState} from "$lib/classes/profileHintState.svelte";
  import TimelineContent from "$lib/components/post/TimelineContent.svelte";
  import ReactionButtonsInMenu from "$lib/components/post/ReactionButtonsInMenu.svelte";
  import ConfirmModal from "$lib/components/ui/ConfirmModal.svelte";
  import { getAccountIdByDid, getDidFromUri } from "$lib/util.js";
  import {getColumnState} from "$lib/classes/columnState.svelte";
  import MediaTimelineItem from "$lib/components/media/MediaTimelineItem.svelte";
  import VideoTimelineItem from "$lib/components/post/VideoTimelineItem.svelte";
  import {getPostState} from "$lib/classes/postState.svelte";
  import MediaTimelineSingleItem from "$lib/components/media/MediaTimelineSingleItem.svelte";
  import {getEditPost, recordToEditorHtml} from "$lib/components/post/timelineUtil";
  import {agentForDid, editTimeRemaining, formatEditRemaining, isEditablePost, loadPostEditTarget, postEditErrorMessage} from "$lib/postEdit";
  import {editClock} from "$lib/components/post/editClock";
  import {autoTitle, chottoBodyToEditorHtml, chottoBodyToPlainText, longPostDeleteTargets, parseChottoBody, readChottoRef} from "$lib/chotto/chotto";
  import {fetchChottoArticle} from "$lib/chotto/mochottApi";
  import {getPollUrl} from "$lib/components/post/embedUtil";
  import {getDownBlueUrl, hasDownloadableMedia} from "$lib/components/post/downBlue";
  import {mergeSourceColor} from "$lib/merge/mergePalette";
  import {refreshAllColumns} from "$lib/components/column/columnRefreshRegistry";
  import {feedSeenAttachment} from "$lib/feedInteractions";
  import {contentLabelling, detectHide} from "$lib/timelineFilter";
  import {appState} from "$lib/classes/appState.svelte";
  import FeedInteractionMenu from "$lib/components/post/FeedInteractionMenu.svelte";

    let {
        _agent = $agent,
        data,
        feed = undefined,
        isReplyExpanded = false,
        isSingle = false,
        isThread = false,
        isMedia = false,
        isPinned = false,
        column = undefined,
        index = 0,
        postNumber = undefined,
        badge = undefined,
        children
    } = $props();

    const columnState = getColumnState();
    const junkColumnState = getColumnState(true);
    const openThread = createThreadOpener();
    const postState = getPostState();
    const mediaView = getContext<{ uri: string; openPost?: (uri: string, index?: number) => boolean } | undefined>('mediaViewUri');

    let isDialogRender = $state(false);
    let isEditDialogRender = $state(false);
    let isMenuOpen = $state(false);
    let isTranslated = false;
    let pulseTranslate = $state(false);
    let hideReply = column?.settings?.timeline?.hideReply
      ? column.settings.timeline.hideReply
      : $settings.timeline?.hideReply || 'all';
    let showRepostedReply = column?.settings?.timeline?.showRepostedReply
      ? column.settings.timeline.showRepostedReply
      : $settings.timeline?.showRepostedReply || false;
    let hideRepost = column?.settings?.timeline?.hideRepost
      ? column.settings.timeline.hideRepost
      : $settings.timeline?.hideRepost || 'all';
    let hideQuote = column?.settings?.timeline?.hideQuote
      ? column.settings.timeline.hideQuote
      : $settings.timeline?.hideQuote || false;
    let simpleReply = $derived(column?.settings?.timeline?.simpleReply
      ? column.settings.timeline.simpleReply
      : $settings.timeline?.simpleReply || false);
    const mergeAccent = $derived(column?.algorithm?.type === 'merge'
      ? mergeSourceColor(column.algorithm.sources, data?.__sourceId)
      : null);
    let threadContext = $derived.by(() => {
      if (!isThread || column?.algorithm?.type !== 'thread') {
        return undefined;
      }

      const _feed = Array.isArray(feed) ? feed : [];

      return {
        feed: _feed,
        postUri: data?.post?.uri,
        authorDid: data?.post?.author?.did,
      };
    });

    if ($settings.general?.deleteConfirmSkip === undefined) {
        $settings.general.deleteConfirmSkip = false;
    }

    const isReasonRepost = (reason: any): reason is AppBskyFeedDefs.ReasonRepost => {
      return !!(reason as AppBskyFeedDefs.ReasonRepost)?.by;
    }

    if (data.reply && !data.reply?.parent) {
        delete data.reply;
    }

    let isHide: boolean = $state(false);
    let isReplyHide: boolean = $state(false);

    detectPostMuteFilter();
    detectRepostMuteFilter();

    function probability(n) {
      return Math.random() < n / 100;
    }

    if (data.post?.author?.did !== _agent.did() && !(showRepostedReply && isReasonRepost(data.reason))) {
        switch (hideReply) {
            case 'all':
                break;
            case 'following':
                if (data.reply && (data?.reply?.parent?.author?.did !== _agent.did() && !data?.reply?.parent?.author?.viewer?.following)) {
                    isHide = true;
                }
                break;
            case 'me':
                if (data.reply && data?.reply?.parent?.author?.did !== _agent.did()) {
                    isHide = true;
                }
                break;
            default:
        }
    }

    if (isReasonRepost(data.reason)) {
        switch (hideRepost) {
            case 'all':
                break;
            case 'many':
                if (probability(25)) {
                    isHide = true;
                }
                break;
            case 'soso':
                if (probability(50)) {
                    isHide = true;
                }
                break;
            case 'less':
                if (probability(75)) {
                    isHide = true;
                }
                break;
            case 'none':
                isHide = true;
                break;
            default:
        }

        if (data.reason.by.viewer?.muted) {
            isHide = true;
        }
    }

    if (hideQuote && column?.algorithm?.type !== 'notification') {
      if (AppBskyEmbedRecord.isView(data?.post?.embed) || AppBskyEmbedRecordWithMedia.isView(data?.post?.embed)) {
        isHide = true;
      }
    }

    const langFilter = column && column.settings?.langFilterEnabled ? column.settings.langFilter : $settings.langFilter;
    if (langFilter && langFilter.length && data.post.record.langs) {
        const isLangMatched = langFilter.some(lang => data.post.record.langs.includes(lang));

        if (!isLangMatched) {
            isHide = true;
        }
    }

    const isContentRendered = column?.style !== 'media' && column?.style !== 'video';
    const moderation = isContentRendered && !isHide ? moderate(data.post) : undefined;
    if (moderation) {
        isHide = isFiltered(moderation, data.post);
    }

    const isReplyRendered = isContentRendered && !isHide && data.reply && !isSingle
        && !data.reply.parent.notFound && !data.reply.parent.blocked && (isThread || !simpleReply);
    const replyRootModeration = isReplyRendered && hasSeparateRoot() ? moderate(data.reply.root) : undefined;
    const replyParentModeration = isReplyRendered ? moderate(data.reply.parent) : undefined;
    isReplyHide = !!replyRootModeration && isFiltered(replyRootModeration, data.reply.root)
        || !!replyParentModeration && isFiltered(replyParentModeration, data.reply.parent);

    function moderate(post: any) {
        return contentLabelling(post, _agent.did(), $settings, appState.labelDefs.current);
    }

    function isFiltered(moderation: ReturnType<typeof contentLabelling>, post: any): boolean {
        return detectHide(moderation, isSingle ? 'contentView' : 'contentList', false, post);
    }

    function hasSeparateRoot(): boolean {
        return isReplyExpanded && data.reply.parent.uri !== data.reply.root.uri && !data.reply.root.notFound && !data.reply.root.blocked;
    }

    async function translation() {
        isMenuOpen = false;
        pulseTranslate = true;
    }

    function copyThreadUrl() {
        const url = 'https://bsky.app/profile/' + data.post.author.handle + '/post/' + data.post.uri.split('/').slice(-1)[0];

        navigator.clipboard.writeText(url)
            .then(() => {
                toast.success($_('success_copy_url'));
            }, () => {
                toast.error($_('failed_copy'));
            });

        isMenuOpen = false;
    }

    function openDownBlue() {
        window.open(getDownBlueUrl(data.post), '_blank', 'noopener');

        isMenuOpen = false;
    }

    function sendMention() {
      const mention = `@${data.post.author.handle}`;
      postState.replaceText(`<span class="editor-mention" data-type="mention" data-id="${mention.slice(1)}">${mention}</span>`)

      isMenuOpen = false;
    }

    async function deletePost(uri: string) {
        const rkey = uri.split('/').slice(-1)[0];
        const _agent = $agents.get(getAccountIdByDid($agents, data.post.author.did));
        isMenuOpen = false;

        try {
            const embedUri = data.post?.embed?.external?.uri
                || data.post?.embed?.media?.external?.uri;
            if (embedUri) {
                const pollInfo = getPollUrl(embedUri);
                if (pollInfo && pollInfo.did === _agent.did()) {
                    try {
                        await _agent.xrpc.post('com.atproto.repo.deleteRecord', {
                            repo: _agent.did(),
                            collection: 'tech.tokimeki.poll.poll',
                            rkey: pollInfo.rkey
                        });
                    } catch (pollError) {
                        console.error('Failed to delete poll from embed:', pollError);
                    }
                }
            }

            await _agent.xrpc.post('com.atproto.repo.deleteRecord', {
                repo: _agent.did(),
                collection: 'app.bsky.feed.post',
                rkey: rkey,
            });

            const ownerDid = _agent.did();
            const longPostTargets = longPostDeleteTargets(data.post.record, ownerDid);
            if (longPostTargets.length) {
                const results = await Promise.allSettled(longPostTargets.map(target => _agent.xrpc.post('com.atproto.repo.deleteRecord', {
                    repo: ownerDid,
                    collection: target.collection,
                    rkey: target.rkey,
                })));
                results.forEach((result, index) => {
                    if (result.status === 'rejected') {
                        console.error(`Failed to delete ${longPostTargets[index].collection}:`, result.reason);
                    }
                });
            }

            columnState.deletePost(uri);
            junkColumnState.deletePost(uri);

            toast.success($_('post_delete_success'));
        } catch (e) {
            toast.error($_('post_delete_failed') + ': ' + e);
        }
    }

    function deletePostStep() {
        if ($settings.general.deleteConfirmSkip) {
            deletePost(data.post.uri);
        } else {
            isDialogRender = true;
        }
    }

    function editPostStep() {
        if ($settings.general.deleteConfirmSkip) {
            editPost();
        } else {
            isEditDialogRender = true;
        }
    }

    async function editPost() {
        const toastId = toast.loading($_('process_to_delete_and_edit'), {
            duration: 100000,
        });

        try {
            const _post = await getEditPost(data);
            const longPost = readChottoRef(data.post.record, data.post.author.did);
            if (longPost) {
                const article = await fetchChottoArticle(longPost.uri);
                const blocks = article ? parseChottoBody(article.contentJSON, data.post.author.did) : null;
                if (!article || !blocks) {
                    throw new Error('Could not load the full text of this long post');
                }
                _post.text = chottoBodyToEditorHtml(blocks);
                if (article.title && article.title !== autoTitle(chottoBodyToPlainText(blocks))) {
                    _post.chottoTitle = article.title;
                }
            }
            postState.replacePost(_post);
            toast.success($_('success_to_delete_and_edit'), {
                id: toastId,
                duration: 2000,
            });

            await deletePost(data.post.uri);
        } catch (e) {
            console.error(e);
            toast.error('Error', {
               id: toastId,
               duration: 5000,
            })
        }
    }

    async function startPostEdit() {
        isMenuOpen = false;
        const authorAgent = agentForDid($agents, data.post.author.did);
        if (!authorAgent) {
            return;
        }

        try {
            const target = await loadPostEditTarget(authorAgent, data.post);
            postState.startEdit({
                text: recordToEditorHtml(target.record),
                json: '',
                lang: target.record.langs?.length ? [...target.record.langs] : 'auto',
                selfLabels: target.lockedLabels.map(val => ({val})),
                edit: target,
            });
        } catch (e) {
            const message = postEditErrorMessage(e);
            toast.error(message ? $_(message.key, message.values) : $_('error') + ': ' + e);
        }
    }

    function handleClick(event) {
        if (carouselDragState.isRecentlyDragged()) {
            return false;
        }

        if (event.target.closest('button') || event.target.closest('.profile-card') || event.target.closest('a') || event.target.closest('.timeline-external') || event.target.closest('.likes-wrap') || event.target.closest('.dialog-modal') || event.target.closest('video') || event.target.closest('.video-player') || event.target.closest('.v2-modal')) {
            return false;
        }

        const selectionText = window.getSelection()?.toString();
        if (selectionText) {
            return false;
        }

        if (mediaView?.openPost) {
            if (!mediaView.openPost(data.post.uri)) {
                openThread(data, _agent);
            }
            return;
        }

        if (event.target.closest('dialog')) {
            return false;
        }

        openThread(data, _agent);
    }

    function report() {
      $reportModal = {
        open: true,
        data: {
          type: 'post',
          uri: data.post.uri,
          cid: data.post.cid,
        }
      }
    }

    function detectRepostMuteFilter() {
        if (!isReasonRepost(data.reason)) {
            return false;
        }

        const did = data.reason?.by.did;

        if (!did) {
            return false;
        }

        if (muteListsState.repostMuteSet.has(did)) {
            isHide = true;
        }
    }

    function detectPostMuteFilter() {
        if (muteListsState.postMuteSet.has(data.post.uri)) {
            isHide = true;
        }
    }

    function mutePost() {
        muteListsState.mutePost(data.post.uri);
        columnState.deletePost(data.post.uri);
        junkColumnState.deletePost(data.post.uri);
        toast.success($_('post_mute_success'));
    }

    function getThreadRootUri(): string {
        return data.reply?.root?.uri || data.post.record?.reply?.root?.uri || data.post.uri;
    }

    async function muteThread() {
        isMenuOpen = false;

        try {
            await _agent.xrpc.post('app.bsky.graph.muteThread', {root: getThreadRootUri()});
            data.post.viewer = {...data.post.viewer, threadMuted: true};
            toast.success($_('thread_mute_success'));
        } catch (e) {
            console.error(e);
        }
    }

    async function unmuteThread() {
        isMenuOpen = false;

        try {
            await _agent.xrpc.post('app.bsky.graph.unmuteThread', {root: getThreadRootUri()});
            data.post.viewer = {...data.post.viewer, threadMuted: false};
            toast.success($_('thread_unmute_success'));
        } catch (e) {
            console.error(e);
        }
    }

    async function registerPin() {
        isMenuOpen = false;

        try {
            await _agent.upsertProfile(_profile => {
                const profile = _profile || {};
                profile.pinnedPost = {
                    uri: data.post.uri,
                    cid: data.post.cid,
                };

                return profile;
            });

            toast.success($_('success_register_pin'));
            refreshAllColumns();
        } catch (e) {

        }
    }

    async function unregisterPin() {
        isMenuOpen = false;

        try {
            await _agent.upsertProfile(_profile => {
                const profile = _profile || {};
                profile.pinnedPost = undefined;

                return profile;
            });

            toast.success($_('success_unregister_pin'));
            refreshAllColumns();
        } catch (e) {

        }
    }

    async function detachQuote(uri: string, unDetach: boolean = false) {
        isMenuOpen = false;
        const rkey = uri.split('/').slice(-1)[0];
        let detachedEmbeddingUris = [];
        let embeddingRules = [];
        const _agent = $agents.get(getAccountIdByDid($agents, getDidFromUri(uri)));

        if (!_agent) {
            return false;
        }

        try {
            const res = await _agent.xrpc.get('com.atproto.repo.getRecord', {repo: _agent.did(), collection: 'app.bsky.feed.postgate', rkey: rkey});
            const value = res.value as { detachedEmbeddingUris?: string[]; embeddingRules?: any[] } | undefined;
            detachedEmbeddingUris = value?.detachedEmbeddingUris || [];
            embeddingRules = value?.embeddingRules || [];
        } catch (e) {
            //
        }

        try {
            const res = await _agent.xrpc.post('com.atproto.repo.putRecord', {
                collection: 'app.bsky.feed.postgate',
                rkey: rkey,
                repo: _agent.did() as string,
                record: {
                    detachedEmbeddingUris: unDetach ? detachedEmbeddingUris.filter(_uri => _uri !== data.post.uri) : [...detachedEmbeddingUris, data.post.uri],
                    embeddingRules: embeddingRules,
                    post: uri,
                    createdAt: new Date().toISOString(),
                }
            });

            const refreshed = await _agent.xrpc.get('app.bsky.feed.getPosts', {uris: [data.post.uri]});

            pulseDetach.set({
                uri: data.post.uri,
                unDetach: unDetach,
                embed: refreshed.posts?.[0]?.embed,
            });

            toast.success(unDetach ? $_('success_un_detach') : $_('success_detach'))
        } catch (e) {
            console.error(e);
            toast.error(String(e));
        }
    }

    async function mute() {
        try {
            await _agent.xrpc.post('app.bsky.graph.muteActor', {actor: data.post.author.did});
            columnState.deletePostsFromDid(data.post.author.did);
            junkColumnState.deletePostsFromDid(data.post.author.did);
            toast.success($_('success_mute_on_menu'));
        } catch (e) {
            console.error(e)
        }
    }

    async function block() {
        try {
            await _agent.xrpc.post('com.atproto.repo.createRecord', {
              repo: _agent.did() as string,
              collection: 'app.bsky.graph.block',
              record: {
                  $type: 'app.bsky.graph.block',
                  subject: data.post.author.did,
                  createdAt: new Date().toISOString(),
              },
            });
            columnState.deletePostsFromDid(data.post.author.did);
            junkColumnState.deletePostsFromDid(data.post.author.did);
            toast.success($_('success_block_on_menu'));
        } catch (e) {
            console.error(e)
        }
    }
</script>

{#if (!isHide)}
  {#if (column?.style === 'media')}
    {#if (hasGalleryImages(data?.post?.embed) || hasGalleryImages(data?.post?.embed?.media))}
      {#if (column?.settings?.mediaColumns === 1)}
        <MediaTimelineSingleItem feed={feed ?? []} {index} {data} {_agent}></MediaTimelineSingleItem>
      {:else}
        <MediaTimelineItem feed={feed ?? []} {index} {data} {_agent}></MediaTimelineItem>
      {/if}
    {/if}
  {:else if (column?.style === 'video')}
    {#if AppBskyEmbedVideo.isView(data?.post?.embed)}
      <VideoTimelineItem feed={feed ?? []} {index} {data} {_agent}></VideoTimelineItem>
    {/if}
  {:else}
    <article class="timeline__item"
             class:timeline__item--compact={$settings?.design.postsLayout === 'compact' || $settings?.design.postsLayout === 'minimum'}
             class:timeline__item--minimum={$settings?.design.postsLayout === 'minimum'}
             class:timeline__item--hide={isHide}
             class:timeline__item--merge-source={mergeAccent}
             style:--merge-source-color={mergeAccent}
             tabindex="-1"
             onclick={handleClick}
             {@attach feedSeenAttachment(_agent, column, data)}
    >
      {#if isPinned}
        <p class="sticky-text"><Pin size={18} color="var(--primary-color)" />{$_('pinned_post')}
        </p>
      {/if}

      {#if (!isThread)}
        {#if (isReasonRepost(data.reason))}
          <p class="timeline-repost-message" data-aturi={data.reason.uri}>
            <ProfileCardWrapper handle={data.reason.by.handle} {_agent}>
              <a href="/profile/{data.reason.by.did}" onclick={() => {profileHintState.set(data.reason.by)}}><Repeat2 size="18" color="var(--primary-color)"></Repeat2><span class="timeline-repost-message__text">{$_('reposted_by', {name: data.reason.by.displayName || data.reason.by.handle})}</span></a>
            </ProfileCardWrapper>
          </p>
        {/if}
      {/if}

      {#if data?.reply?.parent?.notFound || data?.reply?.parent?.blocked}
        <article class="timeline-hidden-item">
          <p class="timeline-hidde-item__text">{$_('deleted_reply')}</p>
        </article>
      {:else if simpleReply && data.reply && !isThread}
        <p class="timeline-repost-message">
          <button style="pointer-events: none;">
            <Reply size="18" color="var(--primary-color)"></Reply>
            <span class="timeline-repost-message__text">{$_('reply_to', {name: data.reply.parent.author.displayName || data.reply.parent.author.handle})}</span>
          </button>
        </p>
      {:else if data.reply && !isSingle}
        {#if hasSeparateRoot()}
          {#if !isReplyHide}
            <div class="timeline__column timeline__column--reply">
              <TimelineContent post={data.reply.root} moderation={replyRootModeration} {_agent} {isMedia} {isSingle} {isTranslated} bind:isHide={isReplyHide} {pulseTranslate}></TimelineContent>
            </div>
          {/if}

          {#if data.reply.parent?.record?.reply?.parent?.uri !== data.reply.root.uri}
            <p class="timeline-read-thread-link">
              <a
                href={'/profile/' + data.reply.root.author.handle + '/post/' + data.reply.root.uri.split('/').slice(-1)[0]}
                onclick={(e) => {e.preventDefault(); openThread({post: data.reply.root}, _agent)}}
              >
                {$_('read_this_thread')}
              </a>
            </p>
          {/if}
        {/if}

        {#if !isReplyHide}
          <div class="timeline__column timeline__column--reply">
            {#if !isReplyExpanded && data.reply.parent.uri !== data.reply.root.uri}
              <span class="timeline-reply-bar"></span>
            {/if}

            <TimelineContent post={data.reply.parent} moderation={replyParentModeration} {_agent} {isMedia} {isSingle} {isTranslated} bind:isHide={isReplyHide} {pulseTranslate}></TimelineContent>
          </div>
        {/if}
      {/if}

      <div class="timeline__column">
        <TimelineContent post={data.post} {moderation} reason={data?.reason} {_agent} {isMedia} {isSingle} {isTranslated} bind:isHide {pulseTranslate} {threadContext} {postNumber} {badge}>
          {@render children?.()}
        </TimelineContent>
      </div>

      <Menu bind:isMenuOpen={isMenuOpen}>
        {#snippet sub()}
          <div class="menu-sub-list">
            <ReactionButtonsInMenu
              {_agent}
              post={data.post}
            ></ReactionButtonsInMenu>
          </div>
        {/snippet}

        {#snippet content()}
          <ul class="timeline-menu-list">
            {#if ($agentDidsSet.has(data.post.author.did))}
              {#if isEditablePost(data.post, $agentDidsSet, editClock.now)}
                <li class="timeline-menu-list__item">
                  <button class="timeline-menu-list__button" onclick={startPostEdit}>
                    <Pencil size="18" color="var(--text-color-1)"></Pencil>
                    {$_('post_edit')}
                    <span class="timeline-menu-list__remaining">{formatEditRemaining(editTimeRemaining(data.post.indexedAt, editClock.now))}</span>
                  </button>
                </li>
              {/if}

              <li class="timeline-menu-list__item timeline-menu-list__item--delete">
                <button class="timeline-menu-list__button" onclick={deletePostStep}>
                  <Trash2 size="18" color="var(--danger-color)"></Trash2>
                  <span class="text-danger">{$_('delete_post')}</span>
                </button>
              </li>

              <li class="timeline-menu-list__item timeline-menu-list__item--delete">
                <button class="timeline-menu-list__button" onclick={editPostStep}>
                  <Pencil size="18" color="var(--danger-color)"></Pencil>
                  {$_('delete_and_edit')}
                </button>
              </li>

              {#if (isPinned)}
                <li class="timeline-menu-list__item timeline-menu-list__item--delete">
                  <button class="timeline-menu-list__button" onclick={unregisterPin}>
                    <Pin size="18" color="var(--text-color-1)"></Pin>
                    {$_('unregister_pin')}
                  </button>
                </li>
              {:else}
                <li class="timeline-menu-list__item timeline-menu-list__item--delete">
                  <button class="timeline-menu-list__button" onclick={registerPin}>
                    <Pin size="18" color="var(--text-color-1)"></Pin>
                    {$_('register_pin')}
                  </button>
                </li>
              {/if}
            {/if}

            <FeedInteractionMenu {_agent} {column} item={data} onsend={() => {isMenuOpen = false}}></FeedInteractionMenu>

            <li class="timeline-menu-list__item timeline-menu-list__item--translate">
              <button class="timeline-menu-list__button" onclick={translation}>
                <Languages size="18" color="var(--text-color-1)"></Languages>
                {$_('translation')}
              </button>
            </li>

            <li class="timeline-menu-list__item timeline-menu-list__item--copy-url">
              <button class="timeline-menu-list__button" onclick={copyThreadUrl}>
                <Copy size="18" color="var(--text-color-1)"></Copy>
                {$_('copy_url')}
              </button>
            </li>

            {#if hasDownloadableMedia(data.post?.embed)}
              <li class="timeline-menu-list__item timeline-menu-list__item--download-down-blue">
                <button class="timeline-menu-list__button" onclick={openDownBlue}>
                  <Download size="18" color="var(--text-color-1)"></Download>
                  {$_('download_down_blue')}
                </button>
              </li>
            {/if}

            <li class="timeline-menu-list__item timeline-menu-list__item--copy-handle">
              <button class="timeline-menu-list__button" onclick={sendMention}>
                <AtSign size="18" color="var(--text-color-1)"></AtSign>
                {$_('send_mention')}
              </button>
            </li>

            <li class="timeline-menu-list__item timeline-menu-list__item--report">
              <button class="timeline-menu-list__button" onclick={() => {$listAddModal = {open: true, author: data.post.author, did: _agent.did()}}}>
                <List size="18" color="var(--text-color-1)"></List>
                {$_('list_instant_manage')}
              </button>
            </li>

            {#if $settings?.general?.enableBluefeed || false}
              <li class="timeline-menu-list__item timeline-menu-list__item--bluefeed">
                <button class="timeline-menu-list__button" onclick={() => {$bluefeedAddModal = {open: true, post: data.post, did: _agent.did()}}}>
                  <Rss size="18" color="var(--text-color-1)"></Rss>
                  {$_('add_bluefeed')}
                </button>
              </li>
            {/if}

            {#if (!$agentDidsSet.has(data.post.author.did))}
              <li class="timeline-menu-list__item timeline-menu-list__item--hide">
                <button class="timeline-menu-list__button" onclick={mutePost}>
                  <EyeOff size="18" color="var(--text-color-1)"></EyeOff>
                  {$_('post_mute_on')}
                </button>
              </li>
            {/if}

            {#if data.post.viewer?.threadMuted}
              <li class="timeline-menu-list__item">
                <button class="timeline-menu-list__button" onclick={unmuteThread}>
                  <Bell size="18" color="var(--text-color-1)"></Bell>
                  {$_('thread_unmute')}
                </button>
              </li>
            {:else}
              <li class="timeline-menu-list__item">
                <button class="timeline-menu-list__button" onclick={muteThread}>
                  <BellOff size="18" color="var(--text-color-1)"></BellOff>
                  {$_('thread_mute')}
                </button>
              </li>
            {/if}

            {#if ($agentDidsSet.has(data.post?.embed?.record?.author?.did || data.post?.embed?.record?.record?.author?.did))}
              {#if (AppBskyEmbedRecord.isViewRecord(data?.post?.embed?.record?.record) || AppBskyEmbedRecord.isViewRecord(data?.post?.embed?.record))}
                <li class="timeline-menu-list__item">
                  <button class="timeline-menu-list__button" onclick={() => {detachQuote(data?.post?.embed?.record?.uri || data?.post?.embed?.record?.record?.uri)}}>
                    <Sticker size="18" color="var(--danger-color)"></Sticker>
                    {$_('detach_quote')}
                  </button>
                </li>
              {/if}
            {/if}

            {#if ((data.post?.embed?.record?.detached || data.post?.embed?.record?.record?.detached) && $agentDidsSet.has(getDidFromUri(data.post?.embed?.record?.uri || data.post?.embed?.record?.record?.uri)))}
              <li class="timeline-menu-list__item">
                <button class="timeline-menu-list__button" onclick={() => {detachQuote(data?.post?.embed?.record?.uri || data?.post?.embed?.record?.record?.uri, true)}}>
                  <Sticker size="18" color="var(--danger-color)"></Sticker>
                  {$_('un_detach_quote')}
                </button>
              </li>
            {/if}

            {#if (!$agentDidsSet.has(data.post.author.did))}
              <li class="timeline-menu-list__item timeline-menu-list__item--report">
                <button class="timeline-menu-list__button" onclick={mute}>
                  <VolumeX size="18" color="var(--danger-color)"></VolumeX>
                  {$_('button_mute')}
                </button>
              </li>

              <li class="timeline-menu-list__item timeline-menu-list__item--report">
                <button class="timeline-menu-list__button" onclick={block}>
                  <ShieldBan size="18" color="var(--danger-color)"></ShieldBan>
                  {$_('button_block')}
                </button>
              </li>

              <li class="timeline-menu-list__item timeline-menu-list__item--report">
                <button class="timeline-menu-list__button" onclick={report}>
                  <Flag size="18" color="var(--danger-color)"></Flag>
                  {$_('report')}
                </button>
              </li>
            {/if}
          </ul>
        {/snippet}
      </Menu>

      {#if (isDialogRender)}
        <ConfirmModal
                onok={() => {deletePost(data.post.uri)}}
                oncancel={() => {isDialogRender = false}}
                confirmationName="deleteConfirmSkip"
                yesText={$_('delete')}
                cancelText={$_('cancel')}
        >
          <h3 class="modal-title modal-title--smaller modal-title--center">{$_('delete_confirm_title')}</h3>
        </ConfirmModal>
      {/if}

      {#if (isEditDialogRender)}
        <ConfirmModal
                onok={editPost}
                oncancel={() => {isEditDialogRender = false}}
                confirmationName="deleteConfirmSkip"
                yesText={$_('delete')}
                cancelText={$_('cancel')}
        >
          <h3 class="modal-title modal-title--smaller modal-title--center">{$_('delete_confirm_title')}</h3>
          <p class="modal-description">{$_('delete_and_edit_confirm_description')}</p>
        </ConfirmModal>
      {/if}

    </article>
  {/if}
{/if}

<style lang="postcss">
  .timeline__item--merge-source {
      &::before {
          content: '';
          position: absolute;
          left: calc(-1 * var(--timeline-padding-x, var(--default-padding, 16px)));
          top: 0;
          bottom: calc(0px - var(--timeline-border-width, 1px));
          width: 3px;
          background-color: var(--merge-source-color);
      }

      :global(.app.bubble) & {
          &::before {
              left: 0;
              top: 12px;
              bottom: 12px;
              border-radius: 0 2px 2px 0;
          }
      }
  }

  .timeline-hidden-item {
      margin-bottom: 16px;
  }

  .timeline__item--hide {
      display: none;
  }

  .timeline-menu-list__remaining {
      margin-left: auto;
      padding-left: 8px;
      color: var(--text-color-3);
      font-variant-numeric: tabular-nums;
  }
</style>
