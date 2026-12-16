<script lang="ts">
  import {_} from 'tokimeki-i18n';
  import { agent, agents, hashtagHistory, settings } from '$lib/stores';
  import { AppBskyEmbedExternal, AppBskyEmbedImages, AppBskyEmbedRecord, AppBskyEmbedRecordWithMedia, AppBskyEmbedVideo, type AppBskyVideoDefsJobStatus } from '$lib/atproto-guards';
  import { LEGACY_IMAGES_EMBED_MAX } from '$lib/components/post/embedImages';
  import { RichText } from '$lib/atproto-richtext';
  import {toast} from 'svelte-sonner'
  import {pushState} from '$app/navigation';
  import {page} from '$app/stores';
  import type {Draft} from '$lib/db';
  import {db} from '$lib/db';
  import DraftModal from "$lib/components/draft/DraftModal.svelte";
  import {getServiceAuthToken} from "$lib/util";
  import {detectRichTextWithEditorJson} from "$lib/components/editor/richtext";
  import { compressImage as compressImageLib, compressImageWithStats } from '$lib/imageCompressor/compressor';
  import PublishPool from "$lib/components/editor/PublishPool.svelte";
  import {getIntervalProcessingUpload} from "$lib/components/editor/videoUtil";
  import {tick} from "svelte";
  import {TID} from "$lib/atproto-tid";
  import {computeCid} from "$lib/components/editor/postUtil";
  import {scrollDirectionState} from "$lib/classes/scrollDirectionState.svelte";
  import {publishState} from "$lib/classes/publishState.svelte";
  import Pencil from '@lucide/svelte/icons/pencil';
  import X from '@lucide/svelte/icons/x';
  import Settings2 from '@lucide/svelte/icons/settings-2';
  import Pin from '@lucide/svelte/icons/pin';
  import PinOff from '@lucide/svelte/icons/pin-off';
  import CalendarClock from '@lucide/svelte/icons/calendar-clock';
  import {getPostState} from "$lib/classes/postState.svelte";
  import {languageDetect} from '$lib/translate';
  import PublishConfigModal from "$lib/components/publish/PublishConfigModal.svelte";
  import ScheduleModal from "$lib/components/publish/ScheduleModal.svelte";
  import { createScheduledPost, uploadScheduleImage, registerWhisperPost, type PostData, type ScheduledImage, type ScheduledExternal, type ThreadPostData, type ProcessedPostContent, type WhisperExpiresIn } from '$lib/scheduleApi';
  import { generatePollOgImage } from '$lib/pollApi';
  import {shortcutManager} from "$lib/keyboard/shortcutManager.svelte";
  import ChottoPublishDialog from "$lib/components/publish/ChottoPublishDialog.svelte";
  import {LONG_POST_FIELD, appendChottoLink, articleUrl, buildAnnouncement, buildChottoArticle, chottoMoreLabel, chottoAttachments, findCidMismatches, isCoverCandidate, resolveTitle, type BlobRef, type ChottoArticle, type ChottoPreview, type MochottPublication} from "$lib/chotto/chotto";
  import {graphemeLen} from "$lib/atproto-richtext";
  import Plus from '@lucide/svelte/icons/plus';
  import {fetchMochottAuthorization, fetchPublicationState} from "$lib/chotto/mochottApi";
  import {PostEditError, agentForDid, postEditErrorMessage, resolveEditedText, submitPostEdit} from "$lib/postEdit";
  import {getColumnState} from "$lib/classes/columnState.svelte";

  const postState = getPostState();
  const columnState = getColumnState();
  const junkColumnState = getColumnState(true);

  let _agent = $derived($agent);
  let editor = $state();
  let groupEl = $state<HTMLElement | undefined>();
  let isDraftModalOpen = $state(false);
  let mentionsHistory = JSON.parse(localStorage.getItem('mentionsHistory')) || [];
  let isEnabled = $state(true);
  let isPublishing = $state(false);
  let isConfigOpen = $state(false);
  let isScheduleModalOpen = $state(false);
  let isScheduleSubmitting = $state(false);
  let writes = [];
  let continuousTags = [];
  let tid: TID | undefined;
  let chottoDialog = $state<{authorizeUrl?: string; preview: ChottoPreview; settle: (confirmed: boolean) => void} | undefined>();
  let isLongPost = $state(false);
  let canSaveDraft = $derived.by(() => {
      const current = postState.posts?.[postState.index];
      return !isPublishing && !!current && !current.edit && (!!current.text || current.images.length > 0 || !!current.embedExternal);
  });

  const isMobile = navigator?.userAgentData?.mobile || false;
  let isMobilePopState = $derived(isMobile ? $page.state.showPublish : false);

  $effect(() => {
      if (publishState.show) {
          tick().then(() => {
              editor?.focus();
          });
      }
  })

  function handleOpen() {
      if (!publishState.show) {
          publishState.show = true;
      }

      tick().then(() => { editor?.focus(); });

      if (isMobile) {
          tick().then(() => {
            pushState('', {
              showPublish: true
            });
          });
      }

      scrollDirectionState.direction = 'up';
  }

  function onClose() {
      if (publishState.show) {
          publishState.show = false;
          editor?.blur();

          if (postState.editing && !isPublishing) {
              postState.clearPosts();
          }

          if (isMobile && $page.state.showPublish) {
              history.back();
          }
      }
  }

  $effect(() => {
      const offOpen = shortcutManager.provide('publish.open', () => {
          handleOpen();
          return true;
      });
      const offClose = shortcutManager.provide('publish.close', () => {
          if (!publishState.show) {
              return false;
          }
          if (publishState.pinned && publishState.layout === 'left') {
              const active = document.activeElement;
              if (active instanceof HTMLElement && groupEl?.contains(active)) {
                  active.blur();
                  return true;
              }
              return false;
          }
          onClose();
          return true;
      });
      const offOpener = postState.provideOpener(handleOpen);
      return () => {
          offOpen();
          offClose();
          offOpener();
      };
  });

  async function saveDraft() {
      if (!_agent) {
          return;
      }

      try {
          await db.drafts.add($state.snapshot({
              ...postState.posts[postState.index],
              id: self.crypto.randomUUID(),
              createdAt: Date.now(),
              owner: _agent.did() as string,
          }));

          if (!publishState.pinned) {
              publishState.show = false;
          }

          postState.clearPosts();

          toast.success($_('draft_add_success'));
      } catch (e) {
          toast.error($_('error') + ': ' + e);
      }
  }

  function openDraft(e) {
      e.preventDefault();
      isDraftModalOpen = true;
  }

  async function handleDraftUse(draft: Draft) {
      isDraftModalOpen = false;
      postState.posts = [{
        ...draft,
        selfLabels: draft.selfLabels || [],
        lang: draft.lang || 'auto',
        threadGate: draft.threadGate || 'everybody',
        postGate: draft.postGate ?? true,
      }];

      tick().then(() => {
          editor?.focus();
      });
  }

  const UPLOAD_MAX_BYTES = 2_000_000;
  const UPLOAD_MAX_DIMENSION = 4000;

  async function compressImage(file: File | Blob): Promise<{ blob: Blob; width: number; height: number }> {
      const stats = await compressImageWithStats(file, {
          outputType: 'image/webp',
          maxSizeMB: UPLOAD_MAX_BYTES / 1024 / 1024,
          maxWidthOrHeight: UPLOAD_MAX_DIMENSION,
          maxQuality: $settings?.general?.losslessImageUpload ? 1.0 : 0.95,
      });
      return { blob: stats.blob, width: stats.width, height: stats.height };
  }

  async function prepareBlobForUpload(image: { file: File | Blob; isGif: boolean }): Promise<{ blob: Blob; width?: number; height?: number }> {
      if (image.isGif && image.file.type === 'image/gif') {
          if (image.file.size > UPLOAD_MAX_BYTES) {
              throw new Error($_('error_gif_too_large'));
          }
          return { blob: image.file };
      }

      try {
          return await compressImage(image.file);
      } catch (e) {
          console.error('Image compression failed:', e);
          throw new Error($_('error_image_compression_failed'));
      }
  }

  async function uploadBlobWithCompression(image) {
      const { blob, width, height } = await prepareBlobForUpload(image);

      const res = await _agent.xrpc.post('com.atproto.repo.uploadBlob', blob, {
          encoding: blob.type,
      });

      return { res, width, height };
  }

  async function uploadExternalImage(_blob) {
      if (_blob) {
          try {
              const imageRes = await fetch(_blob);
              let blob = await imageRes.blob();

              if (blob.type === 'image/gif') {
                  blob = await compressImageLib(blob, {
                      maxSizeMB: 1_000_000 / 1024 / 1024,
                      maxWidthOrHeight: 3000,
                      initialQuality: 0.8,
                  });
              } else if (blob.size > UPLOAD_MAX_BYTES) {
                  blob = await compressImageLib(blob, {
                      outputType: 'image/webp',
                      maxSizeMB: UPLOAD_MAX_BYTES / 1024 / 1024,
                      maxWidthOrHeight: UPLOAD_MAX_DIMENSION,
                  });
              }

              const res = await _agent.xrpc.post('com.atproto.repo.uploadBlob', blob, {
                  encoding: blob.type,
              });
              return res.blob;
          } catch (e) {
              toast.error(String(e));
          }
      }
  }

  async function publishAll() {
      if (isEnabled || !_agent) {
          return false;
      }

      if (postState.editing) {
          return saveEdit(postState.posts?.[0]);
      }

      if (isLongPost && postState.posts?.length === 1) {
          return publishChotto(postState.posts[0]);
      }

      isPublishing = true;
      const toastId = toast.loading($_('process_to_post'));

      let i = 1;
      let root;
      let parent;
      let _replyRef;

      try {
          for (const post of postState.posts) {
              toast.loading($_('process_to_post') + '(' + i + '/' + postState.posts.length +  ')', {
                  id: toastId,
                  duration: 100000,
              })
              parent = await publish(post, _replyRef);

              if (postState.posts.length > 1 && i === 1) {
                  root = structuredClone(parent);
              }

              _replyRef = {
                  root: root,
                  parent: parent,
              }

              i = i + 1;
          }

          const whisperDuration = postState.posts[0]?.whisper;
          const isWhisperPost = whisperDuration && postState.posts.length === 1 && parent;

          if (isWhisperPost) {
              const whisperPost = postState.posts[0];

              if (whisperPost.replyRef) {
                  throw new Error($_('whisper_no_reply'));
              }
              if (whisperPost.quotePost?.uri) {
                  throw new Error($_('whisper_no_quote'));
              }
              
              const postWrite = writes.find(w => w.collection === 'app.bsky.feed.post');
              if (postWrite) {
                  const rkey = postWrite.rkey;
                  const uri = `at://${_agent.did()}/app.bsky.feed.post/${rkey}`;
                  const createdAt = new Date().toISOString();

                  const threadGateIndex = writes.findIndex(w => w.collection === 'app.bsky.feed.threadgate');
                  const threadGateWrite = {
                      $type: 'com.atproto.repo.applyWrites#create',
                      collection: 'app.bsky.feed.threadgate',
                      rkey: rkey,
                      value: {
                          createdAt: createdAt,
                          post: uri,
                          allow: [],
                      },
                  };
                  if (threadGateIndex >= 0) {
                      writes[threadGateIndex] = threadGateWrite;
                  } else {
                      writes.push(threadGateWrite);
                  }

                  const postGateIndex = writes.findIndex(w => w.collection === 'app.bsky.feed.postgate');
                  const postGateWrite = {
                      $type: 'com.atproto.repo.applyWrites#create',
                      collection: 'app.bsky.feed.postgate',
                      rkey: rkey,
                      value: {
                          createdAt: createdAt,
                          post: uri,
                          detachedEmbeddingUris: [],
                          embeddingRules: [{
                              $type: 'app.bsky.feed.postgate#disableRule',
                          }],
                      },
                  };
                  if (postGateIndex >= 0) {
                      writes[postGateIndex] = postGateWrite;
                  } else {
                      writes.push(postGateWrite);
                  }
              }

              toast.loading($_('whisper_registering'), { id: toastId });

              const whisperResult = await registerWhisperPost(
                  _agent,
                  parent.uri,
                  parent.cid,
                  whisperDuration as WhisperExpiresIn
              );

              if (!whisperResult) {
                  throw new Error($_('whisper_register_failed'));
              }
          }

          await _agent.xrpc.post('com.atproto.repo.applyWrites', {
              repo: _agent.did(),
              writes: writes,
              validate: false,
          });

          await afterPublish();

          isPublishing = false;
          toast.success(isWhisperPost ? $_('whisper_success') : $_('success_to_post'), {
              id: toastId,
              duration: 1500,
          });
      } catch (e) {
          isPublishing = false;
          isEnabled = false;

          console.error(e);
          toast.error('Error: ' + e, {
              id: toastId,
              duration: 5000,
          });

          writes = [];
          tid = undefined;
      }
  }

  function finishEdit() {
      postState.clearPosts();
      if (!publishState.pinned) {
          onClose();
      }
  }

  async function saveEdit(post: any) {
      const target = post.edit;
      const editAgent = agentForDid($agents, target.did);
      if (!editAgent) {
          return false;
      }

      isPublishing = true;
      isEnabled = true;
      const toastId = toast.loading($_('post_edit_saving'));

      try {
          const edited = await resolveEditedText(editAgent, target.record, post.text, post.json);
          const langs = Array.isArray(post.lang) ? post.lang : (target.record.langs ?? []);
          const indexed = await submitPostEdit(editAgent, $state.snapshot(target), {
              ...edited,
              langs,
              alts: target.images.map((image: {alt: string}) => image.alt),
              labels: (post.selfLabels ?? []).map((label: {val: string}) => label.val),
          });
          const patch = {
              record: indexed.record,
              cid: indexed.cid,
              editedAt: indexed.editedAt,
              embed: indexed.embed,
              labels: indexed.labels,
          };
          columnState.updatePost(target.uri, patch);
          junkColumnState.updatePost(target.uri, patch);

          isPublishing = false;
          isEnabled = false;
          finishEdit();
          toast.success($_('post_edit_success'), {id: toastId, duration: 1500});
      } catch (e) {
          isPublishing = false;
          isEnabled = false;
          console.error(e);
          const message = postEditErrorMessage(e);
          toast.error(message ? $_(message.key, message.values) : 'Error: ' + e, {id: toastId, duration: 5000});

          if (e instanceof PostEditError && (e.reason === 'notConfirmed' || e.reason === 'changed' || e.reason === 'expired')) {
              finishEdit();
          }
      }
  }

  function askChottoPublish(preview: ChottoPreview, authorizeUrl?: string): Promise<boolean> {
      return new Promise(resolve => {
          chottoDialog = {
              authorizeUrl,
              preview,
              settle: (confirmed: boolean) => {
                  chottoDialog = undefined;
                  resolve(confirmed);
              },
          };
      });
  }

  async function isMochottConnected(): Promise<boolean> {
      return (await fetchMochottAuthorization(_agent)).authorized;
  }

  async function resolveMochottPublication(did: string, previewing: Promise<ChottoPreview>): Promise<MochottPublication | null> {
      const [authorization, state, preview] = await Promise.all([fetchMochottAuthorization(_agent), fetchPublicationState(did), previewing]);
      if (authorization.authorized) {
          if (state.kind !== 'registered') {
              throw new Error('Publication not found');
          }
          return (await askChottoPublish(preview)) ? state : null;
      }
      if (!(await askChottoPublish(preview, authorization.authorizeUrl))) {
          return null;
      }
      const publication = await fetchPublicationState(did);
      if (publication.kind !== 'registered') {
          throw new Error('Publication not found');
      }
      return publication;
  }

  async function uploadChottoCover(image: any, uploaded: BlobRef | undefined): Promise<BlobRef | undefined> {
      if (!image || isCoverCandidate(uploaded)) {
          return uploaded;
      }

      try {
          const stats = await compressImageWithStats(image.file, {
              outputType: 'image/webp',
              maxSizeMB: 0.95,
              maxWidthOrHeight: 2000,
          });
          const res = await _agent.xrpc.post('com.atproto.repo.uploadBlob', stats.blob, {
              encoding: stats.blob.type,
          });
          return isCoverCandidate(res.blob) ? res.blob : undefined;
      } catch (e) {
          console.error('Cover image failed:', e);
          return undefined;
      }
  }

  async function publishChotto(post: any) {
      const did = _agent.did();
      const handle = _agent.handle();
      if (!did || !handle || post.replyRef || post.video || post.poll || post.whisper) {
          return false;
      }
      const articleRkey = TID.nextStr();

      isEnabled = true;
      const drafting = resolvePostLangs(post.lang, post.text).then(langs => {
          const more = chottoMoreLabel(langs);
          return {langs, more, announcement: buildAnnouncement(post.json, post.text, graphemeLen(more))};
      });
      let publication: MochottPublication | null;

      try {
          publication = await resolveMochottPublication(did, drafting.then(({more, announcement}) => ({
              title: resolveTitle(post.chottoTitle || '', post.text),
              chars: graphemeLen(post.text.trim()),
              images: post.images.length,
              excerpt: announcement.text.replace(/…$/u, ''),
              more,
          })));
      } catch (e) {
          isEnabled = false;
          console.error(e);
          toast.error($_('failed_to_post') + ': ' + e, {duration: 5000});
          return false;
      }

      if (!publication) {
          isEnabled = false;
          return false;
      }

      const registered = publication;
      const {langs, more, announcement} = await drafting;
      isPublishing = true;
      const toastId = toast.loading($_('process_to_post'));
      const quote = post.quotePost ? {
          title: post.quotePost.displayName || post.quotePost.name || post.quotePost.record?.name,
          description: post.quotePost.description || post.quotePost.record?.description,
      } : undefined;

      try {
          const built: {article?: ChottoArticle; cid?: string} = {};

          const posted = await publish({
              ...$state.snapshot(post),
              text: announcement.text,
              json: announcement.json,
              lang: langs,
              video: undefined,
              poll: undefined,
              whisper: undefined,
          }, undefined, {
              tailLink: {label: more, uri: articleUrl(handle, articleRkey)},
              extend: async (record) => {
                  const {images, cards} = chottoAttachments(record.embed, quote);
                  const cover = await uploadChottoCover(post.images[0], images[0]?.blob);
                  const article = buildChottoArticle({
                      did,
                      handle,
                      publication: registered,
                      articleRkey,
                      now: new Date().toISOString(),
                      title: post.chottoTitle || '',
                      text: post.text,
                      json: post.json,
                      images,
                      cards,
                      cover,
                      labels: (post.selfLabels || []).map((label: { val: string }) => label.val),
                  });
                  const cid = await computeCid(article.record);
                  writes.push(article.write);
                  built.article = article;
                  built.cid = cid;
                  return {[LONG_POST_FIELD]: {uri: article.uri, cid}};
              },
          });

          const {article, cid: articleCid} = built;
          if (!article || !articleCid) {
              throw new Error('The long post could not be built');
          }

          if (article.document && posted) {
              writes.push(article.document(posted));
          }

          const response = await _agent.xrpc.post('com.atproto.repo.applyWrites', {
              repo: did,
              writes: writes,
              validate: false,
          });

          const mismatched = findCidMismatches(response?.results, posted ? [{uri: article.uri, cid: articleCid}, posted] : [{uri: article.uri, cid: articleCid}]);
          if (mismatched.length) {
              console.error('Long post: the PDS computed a different CID for', mismatched);
          }

          await afterPublish();

          isPublishing = false;
          toast.success($_('success_to_post'), {
              id: toastId,
              duration: 1500,
          });
      } catch (e) {
          isPublishing = false;
          isEnabled = false;

          console.error(e);
          toast.error('Error: ' + e, {
              id: toastId,
              duration: 5000,
          });

          writes = [];
          tid = undefined;
      }
  }

  async function afterPublish(rt = undefined) {
      if (rt && Array.isArray(rt.facets)) {
          try {
              const dids: string[] = rt.facets.map(facet => {
                  if (facet.features[0].did) {
                      return facet.features[0].did as string
                  }
              }).filter(results => results !== undefined);
              const promises = dids.map(did => _agent.xrpc.get('com.atproto.repo.describeRepo', {repo: did}));
              let actors: { did: string; handle: string; isHistory: boolean; }[] = [];

              await Promise.all(promises)
                  .then(ress => {
                      actors = ress.map(res => {
                          return {
                              did: res.did,
                              handle: res.handle,
                              isHistory: true,
                          }
                      });
                  })

              mentionsHistory = [...actors, ...mentionsHistory];
              mentionsHistory = Array.from(new Set(mentionsHistory.map(a => a.did))).map(did => {
                  return mentionsHistory.find(a => a.did === did)
              });
              if (mentionsHistory.length > 4) {
                  mentionsHistory = mentionsHistory.slice(0, 4);
              }
              localStorage.setItem('mentionsHistory', JSON.stringify(mentionsHistory));
          } catch (e) {
              // do nothing.
          }
      }

      isEnabled = false;
      if (!publishState.pinned) {
          onClose();
      }
      postState.clearPosts();
      writes = [];
      tid = undefined;

      if (publishState.pinned) {
          await tick();
          editor?.focus();
      }

      if ($settings?.general?.continuousTag && continuousTags.length) {
        const tagsText = continuousTags.map(tag => `<span class="editor-hashtag">${tag.startsWith('$') ? tag : '#' + tag}</span>`).join(' ');
        postState.replaceText('<br>' + tagsText);
        await tick();
        editor?.focus('start');
      }
  }

  type PublishOptions = {
      tailLink?: { label: string; uri: string };
      extend?: (record: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };

  async function resolvePostLangs(postLang: any, text: string): Promise<string[]> {
      let lang = postLang === 'auto' ? await languageDetect(text) : postLang;
      if (!lang.length && $settings?.general?.userLanguage) {
          lang = [$settings.general.userLanguage];
      }
      return Array.isArray(lang) ? lang : [lang];
  }

  async function publish(post, treeReplyRef = undefined, options: PublishOptions = {}) {
      isEnabled = true;

      let embed: AppBskyEmbedImages.Main | AppBskyEmbedRecord.Main | AppBskyEmbedRecordWithMedia.Main | AppBskyEmbedExternal.Main | undefined;
      let embedMedia: any;
      let mediaImageCount = 0;
      let embedVideo: AppBskyEmbedVideo.Main;
      let embedRecord: AppBskyEmbedRecord.Main;
      let embedRecordWithMedia: AppBskyEmbedRecordWithMedia.Main;
      let embedExternal: AppBskyEmbedExternal.Main | undefined = post.embedExternal || undefined;
      let lang: string[] = [];
      let selfLabels = [];

      const images = post.images;

      if (!post.text && !images.length && !embedExternal) {
          isEnabled = false;
          return false;
      }

      lang = await resolvePostLangs(post.lang, post.text);

      selfLabels = post.selfLabels ? post.selfLabels : [];

      if (images.length) {
          const filePromises = images.map((image: any) => {
              return uploadBlobWithCompression(image);
          });

          await Promise.all(filePromises)
              .then(results => {
                  const built = results.map((result, index) => ({
                      image: result.res.blob,
                      alt: images[index].alt || '',
                      aspectRatio: {
                          width: result.width ?? (images[index].width || undefined),
                          height: result.height ?? (images[index].height || undefined),
                      }
                  }));
                  mediaImageCount = built.length;

                  if (built.length <= LEGACY_IMAGES_EMBED_MAX) {
                      embedMedia = {
                          $type: 'app.bsky.embed.images',
                          images: built,
                      };
                  } else {
                      embedMedia = {
                          $type: 'app.bsky.embed.gallery',
                          items: built.map(item => ({
                              $type: 'app.bsky.embed.gallery#image',
                              ...item,
                          })),
                      };
                  }
              })
              .catch(error => {
                  isEnabled = false;
                  embedMedia = undefined;
                  mediaImageCount = 0;
                  throw new Error(error);
              });
      }

      if (post.video) {
          const videoToastId = toast.loading($_('process_to_video_upload'));

          try {
              const token = await getServiceAuthToken({lxm: 'com.atproto.repo.uploadBlob', exp: Math.floor(Date.now() / 1000) + 60 * 30}, _agent);

              const xhr = new XMLHttpRequest();
              const res = await new Promise<AppBskyVideoDefsJobStatus>((resolve, reject) => {
                  xhr.upload.addEventListener('progress', e => {
                      const progress = e.loaded / e.total;

                      toast.loading($_('process_to_video_upload') + '(' + Math.round(progress * 100) + '%)', {
                          id: videoToastId,
                          duration: 100000,
                      });
                  })
                  xhr.onloadend = () => {
                      if (xhr.readyState === 4) {
                          const uploadRes = JSON.parse(
                              xhr.responseText,
                          ) as AppBskyVideoDefsJobStatus
                          resolve(uploadRes)
                      } else {
                          reject(new Error(xhr.statusText));
                      }
                  }
                  xhr.onerror = () => {
                      reject(new Error(xhr.statusText));
                  }

                  xhr.open('POST', `https://video.bsky.app/xrpc/app.bsky.video.uploadVideo?did=${_agent.did()}&name=${self.crypto.randomUUID()}.${post.video.ext}`, true)
                  xhr.setRequestHeader('Content-Type', post.video.mimeType)
                  xhr.setRequestHeader('Authorization', 'Bearer ' + token)
                  xhr.send(post.video.bytes)
              })

              if (res.jobId) {
                  toast.loading($_('process_to_video_upload_processing'), {
                      id: videoToastId,
                      duration: 1000000,
                  });

                  try {
                      res.blob = await getIntervalProcessingUpload(res.jobId);
                  } catch (e) {
                      console.error(e);
                      throw new Error('Upload failed');
                  }
              }

              if (res.blob) {
                  embedVideo = {
                      $type: 'app.bsky.embed.video',
                      video: res.blob,
                      aspectRatio: {
                          width: post.video?.aspectRatio?.width || 1280,
                          height: post.video?.aspectRatio?.height || 720,
                      }
                  }

                  toast.success($_('success_to_video_upload'), {
                      id: videoToastId,
                      duration: 1500,
                  });
              } else {
                  throw new Error('Upload failed');
              }
          } catch (e) {
              toast.error('Video upload failed!!!', {
                  id: videoToastId,
                  duration: 5000,
              });
              console.error(e);
              throw new Error(e);
          }
      }

      if (post?.quotePost?.uri) {
          embedRecord = {
              $type: 'app.bsky.embed.record',
              record: {
                  cid: post.quotePost.cid,
                  uri: post.quotePost.uri,
              },
          }
      }

      if (embedVideo && post?.quotePost?.uri) {
          embedRecordWithMedia = {
              $type: 'app.bsky.embed.recordWithMedia',
              media: embedVideo,
              record: embedRecord,
          }

          embed = embedRecordWithMedia;
      } else if (embedVideo) {
          embed = embedVideo;
      } else if (mediaImageCount && post?.quotePost?.uri) {
          embedRecordWithMedia = {
              $type: 'app.bsky.embed.recordWithMedia',
              media: embedMedia,
              record: embedRecord,
          }

          embed = embedRecordWithMedia;
      } else if (embedExternal && post?.quotePost?.uri) {
          embedExternal.external.thumb = await uploadExternalImage(post?.externalImageBlob);
          embedRecordWithMedia = {
              $type: 'app.bsky.embed.recordWithMedia',
              media: embedExternal,
              record: embedRecord,
          }

          embed = embedRecordWithMedia;
      } else {
          if (mediaImageCount) {
              embed = embedMedia;
          }

          if (post?.quotePost?.uri) {
              embed = embedRecord;
          }

          if (embedExternal && !mediaImageCount && !post?.quotePost?.uri) {
              embed = embedExternal;
              embed.external.thumb = await uploadExternalImage(post?.externalImageBlob);
          }
      }

      let pollRkey: string | undefined;
      if (post.poll && post.poll.options.length >= 2) {
          pollRkey = TID.next(tid).toString();

          const pollUrl = `https://poll.tokimeki.tech/p/${_agent.did()}/${pollRkey}?options=${post.poll.options.length}`;

          let pollThumb;
          try {
              const ogBlob = await generatePollOgImage(post.poll.options);
              const uploadRes = await _agent.xrpc.post('com.atproto.repo.uploadBlob', ogBlob, {
                  encoding: 'image/png',
              });
              pollThumb = uploadRes.blob;
          } catch (e) {
              console.error('Failed to generate poll OG image:', e);
          }

          const pollEmbed: AppBskyEmbedExternal.Main = {
              $type: 'app.bsky.embed.external',
              external: {
                  uri: pollUrl,
                  title: $_('poll_message_for_external') + ': ' + post.poll.options.slice(0, 2).join(' / '),
                  description: post.poll.options.join(' / ') + '\nPowered by TOKIMEKI',
                  thumb: pollThumb,
              }
          };

          if (post?.quotePost?.uri) {
              embed = {
                  $type: 'app.bsky.embed.recordWithMedia',
                  media: pollEmbed,
                  record: embedRecord,
              };
          } else {
              embed = pollEmbed;
          }
      }

      if (post.whisper) {
          const whisperRecord = {
              $type: 'app.bsky.embed.record',
              record: lang.includes('ja') ? {
                  cid: 'bafyreia3u6rl6sybumugib4avuraqsw7c7g5vw2g5hcyo4dymneowpv6ly',
                  uri: 'at://did:plc:kusw4jmi6pvatlr73xtxkey4/app.bsky.feed.post/3madjyz3o2c2g',
              } : {
                  cid: 'bafyreic7ypi6fxg5t3v6fivpuc4b2pwsxw2qdmw5l4fhdft5sl63hscykm',
                  uri: 'at://did:plc:kusw4jmi6pvatlr73xtxkey4/app.bsky.feed.post/3madk2374sk2g',
              },
          };

          if (mediaImageCount) {
              embed = {
                  $type: 'app.bsky.embed.recordWithMedia',
                  media: embedMedia,
                  record: whisperRecord,
              };
          } else {
              embed = whisperRecord;
          }
      }

      let rt: RichText | undefined;

      if (post.text) {
          rt = await detectRichTextWithEditorJson(_agent, post.text, post.json);
      }

      const shortReplyRef = post.replyRef ? {
          root: {
              cid: post.replyRef.data.root.cid,
              uri: post.replyRef.data.root.uri,
          },
          parent: {
              cid: post.replyRef.data.parent.cid,
              uri: post.replyRef.data.parent.uri,
          }
      } : undefined;

      let recordText = rt ? rt.text : '';
      let recordFacets: unknown[] | undefined = rt ? rt.facets : undefined;
      if (options.tailLink) {
          ({text: recordText, facets: recordFacets} = appendChottoLink(recordText, recordFacets, options.tailLink.label, options.tailLink.uri));
      }

      tid = TID.next(tid);
      const rkey = tid.toString()
      const uri = `at://${_agent.did()}/app.bsky.feed.post/${rkey}`

      try {
          const record: Record<string, unknown> = {
              $type: 'app.bsky.feed.post',
              embed: embed,
              facets: recordFacets,
              text: recordText,
              createdAt: new Date().toISOString(),
              reply: treeReplyRef || shortReplyRef,
              langs: lang.length ? lang : undefined,
              labels: selfLabels.length ? {
                  $type: 'com.atproto.label.defs#selfLabels',
                  values: selfLabels || [],
              } : undefined,
              via: 'TOKIMEKI',
          };

          if (options.extend) {
              Object.assign(record, await options.extend(record));
          }

          if (post.whisper) {
              const durationMs: Record<string, number> = {
                  '10m': 10 * 60 * 1000,
                  '30m': 30 * 60 * 1000,
                  '1h': 60 * 60 * 1000,
                  '6h': 6 * 60 * 60 * 1000,
                  '12h': 12 * 60 * 60 * 1000,
                  '24h': 24 * 60 * 60 * 1000,
              };
              record['tech.tokimeki.whisper.expiredAt'] = new Date(Date.now() + (durationMs[post.whisper] || durationMs['1h'])).toISOString();
          }

          if (post.video?.audioMeta?.isAudio) {
              record['tech.tokimeki.audio'] = {
                  isAudio: true,
                  title: post.video.audioMeta.title || undefined,
                  artist: post.video.audioMeta.artist || undefined,
                  durationMs: post.video.audioMeta.durationMs || undefined,
              };
          }

          writes.push({
              $type: 'com.atproto.repo.applyWrites#create',
              collection: 'app.bsky.feed.post',
              rkey: rkey,
              value: record,
          })

          if (post.threadGate !== 'everybody' && !post.replyRef) {
              let allow = [];

              if (Array.isArray(post.threadGate)) {
                  allow = post.threadGate.map(item => {
                      if (item === 'mention') {
                          return {
                              $type: 'app.bsky.feed.threadgate#mentionRule',
                          }
                      } else if(item === 'following') {
                          return {
                              $type: 'app.bsky.feed.threadgate#followingRule',
                          }
                      } else if(item === 'follower') {
                          return {
                              $type: 'app.bsky.feed.threadgate#followerRule',
                          }
                      } else {
                          return {
                              $type: 'app.bsky.feed.threadgate#listRule',
                              list: item,
                          }
                      }
                  })
              }

              writes.push({
                  $type: 'com.atproto.repo.applyWrites#create',
                  collection: 'app.bsky.feed.threadgate',
                  rkey: rkey,
                  value: {
                      createdAt: new Date().toISOString(),
                      post: uri,
                      allow: allow,
                  }
              })
          }

          if (post.postGate === false) {
              writes.push({
                  $type: 'com.atproto.repo.applyWrites#create',
                  collection: 'app.bsky.feed.postgate',
                  rkey: rkey,
                  value: {
                      createdAt: new Date().toISOString(),
                      detachedEmbeddingUris: [],
                      embeddingRules: [{
                          $type: 'app.bsky.feed.postgate#disableRule',
                      }],
                      post: uri,
                  }
              })
          }

          if (pollRkey && post.poll) {
              const durationMs: Record<string, number> = {
                  '5m': 5 * 60 * 1000,
                  '1h': 60 * 60 * 1000,
                  '6h': 6 * 60 * 60 * 1000,
                  '12h': 12 * 60 * 60 * 1000,
                  '1d': 24 * 60 * 60 * 1000,
                  '3d': 3 * 24 * 60 * 60 * 1000,
                  '7d': 7 * 24 * 60 * 60 * 1000,
              };
              const endsAt = new Date(Date.now() + (durationMs[post.poll.duration] || durationMs['1d'])).toISOString();
              const postCid = await computeCid(record);

              writes.push({
                  $type: 'com.atproto.repo.applyWrites#create',
                  collection: 'tech.tokimeki.poll.poll',
                  rkey: pollRkey,
                  value: {
                      $type: 'tech.tokimeki.poll.poll',
                      subject: {
                          uri: uri,
                          cid: postCid,
                      },
                      options: post.poll.options,
                      createdAt: new Date().toISOString(),
                      endsAt: endsAt,
                  }
              })
          }

          if (rt?.facets) {
              const allTags = rt.facets.map(facet => {
                  if (facet?.features[0]?.tag) {
                      return facet.features[0].tag as string;
                  }
              }).filter(Boolean);
              const hashTags = allTags.filter(tag => !tag.startsWith('$'));
              let _hashtagHistory = [...hashTags, ...$hashtagHistory];
              _hashtagHistory = [...new Set(_hashtagHistory)];
              $hashtagHistory = _hashtagHistory.filter(Boolean);

              if ($settings?.general?.continuousTag) {
                  continuousTags = allTags;
              }

              if ($hashtagHistory.length > 4) {
                  $hashtagHistory = $hashtagHistory.slice(0, 4);
              }
              localStorage.setItem('hashtagHistory', JSON.stringify($hashtagHistory));
          }

          return {
              cid: await computeCid(record),
              uri,
          };
      } catch (error) {
          console.error((error as Error).message);
          toast.error($_('failed_to_post') + ':' + (error as Error).message);
          isEnabled = false;
          throw error;
      }
  }

  function applyAddThread() {
      postState.posts.splice(postState.index + 1, 0, $state.snapshot(postState.initPost));
      postState.index = postState.index + 1;
      tick().then(() => {
          editor?.focus();
      })
  }

  function applyChangeThread(index) {
      postState.index = index;
  }

  function applyDeleteThread(index) {
      postState.posts.splice(index, 1);

      if (postState.index !== 0) {
          postState.index = postState.index - 1;
      }

      tick().then(() => {
          editor?.focus();
      })
  }

  const SCHEDULE_THUMB_INDEX_BASE = 1000;

  async function processScheduleImages(
      images: any[],
      tempPostId: string,
      indexOffset: number
  ): Promise<ScheduledImage[]> {
      const scheduledImages: ScheduledImage[] = [];
      for (let i = 0; i < images.length; i++) {
          const img = images[i];
          const prepared = await prepareBlobForUpload(img);
          const compressed = prepared.blob;
          const fileToUpload = compressed instanceof File
              ? compressed
              : new File([compressed], 'image.jpg', { type: compressed.type });
          const storagePath = await uploadScheduleImage(_agent, {
              file: fileToUpload,
              postId: tempPostId,
              index: indexOffset + i,
          });
          if (!storagePath) {
              throw new Error($_('schedule_image_upload_error'));
          }
          scheduledImages.push({
              storagePath,
              alt: img.alt || '',
              mimeType: compressed.type,
              width: prepared.width ?? img.width,
              height: prepared.height ?? img.height,
          });
      }
      return scheduledImages;
  }

  async function processScheduleExternal(
      post: any,
      tempPostId: string,
      thumbIndex: number
  ): Promise<ScheduledExternal | undefined> {
      if (!post.embedExternal?.external) return undefined;

      const ext = post.embedExternal.external;
      const scheduledExternal: ScheduledExternal = {
          uri: ext.uri,
          title: ext.title || '',
          description: ext.description || '',
      };

      if (post.externalImageBlob) {
          const base64Response = await fetch(post.externalImageBlob);
          const blob = await base64Response.blob();
          const thumbFile = new File([blob], 'thumb.jpg', { type: blob.type || 'image/jpeg' });
          const thumbPath = await uploadScheduleImage(_agent, {
              file: thumbFile,
              postId: tempPostId,
              index: thumbIndex,
          });
          if (thumbPath) {
              scheduledExternal.thumbStoragePath = thumbPath;
              scheduledExternal.thumbMimeType = thumbFile.type;
          }
      }
      return scheduledExternal;
  }

  function buildThreadGateAllow(threadGate: any): any[] {
      if (!Array.isArray(threadGate)) return [];
      return threadGate.map((item: string) => {
          if (item === 'mention') {
              return { $type: 'app.bsky.feed.threadgate#mentionRule' };
          } else if (item === 'following') {
              return { $type: 'app.bsky.feed.threadgate#followingRule' };
          } else if (item === 'follower') {
              return { $type: 'app.bsky.feed.threadgate#followerRule' };
          } else {
              return { $type: 'app.bsky.feed.threadgate#listRule', list: item };
          }
      });
  }

  async function processSchedulePostContent(
      post: any,
      tempPostId: string,
      imageIndexOffset: number,
      externalThumbIndex: number
  ): Promise<ProcessedPostContent> {
      let rt: RichText | undefined;
      if (post.text) {
          rt = await detectRichTextWithEditorJson(_agent, post.text, post.json);
      }

      const lang = (!post.lang || post.lang === 'auto') ? await languageDetect(post.text) : post.lang;

      let scheduledImages: ScheduledImage[] | undefined;
      let hasImages = false;
      if (post.images && post.images.length > 0) {
          scheduledImages = await processScheduleImages(post.images, tempPostId, imageIndexOffset);
          hasImages = true;
      }

      const scheduledExternal = await processScheduleExternal(post, tempPostId, externalThumbIndex);
      if (scheduledExternal?.thumbStoragePath) {
          hasImages = true;
      }

      return {
          text: rt ? rt.text : '',
          facets: rt?.facets,
          langs: Array.isArray(lang) ? lang : lang ? [lang] : undefined,
          labels: post.selfLabels?.length ? {
              $type: 'com.atproto.label.defs#selfLabels',
              values: post.selfLabels,
          } : undefined,
          images: scheduledImages,
          external: scheduledExternal,
          quotePost: post.quotePost ? { uri: post.quotePost.uri, cid: post.quotePost.cid } : undefined,
          hasImages,
      };
  }

  function applyReplyRef(postData: PostData, replyRef: any): void {
      if (replyRef?.data) {
          postData.reply = {
              root: { uri: replyRef.data.root.uri, cid: replyRef.data.root.cid },
              parent: { uri: replyRef.data.parent.uri, cid: replyRef.data.parent.cid },
          };
      }
  }

  function applyGates(postData: PostData, post: any): void {
      if (post.threadGate !== 'everybody' && !post.replyRef) {
          postData.threadgate = {
              $type: 'app.bsky.feed.threadgate',
              post: '',
              allow: buildThreadGateAllow(post.threadGate),
          };
      }
      if (post.postGate === false) {
          postData.postgate = {
              embeddingRules: [{ $type: 'app.bsky.feed.postgate#disableRule' }],
          };
      }
  }

  async function handleSchedulePost(scheduledAt: Date) {
      if (isEnabled || !_agent) {
          return;
      }

      if (postState.posts.some(p => p.video)) {
          toast.error($_('schedule_video_not_supported'));
          return;
      }

      isScheduleSubmitting = true;
      isPublishing = true;

      try {
          const tempPostId = crypto.randomUUID();
          const firstPost = postState.posts[0];
          let hasAnyImages = false;
          let postData: PostData;

          if (postState.posts.length > 1) {
              const threadPosts: ThreadPostData[] = [];
              let imageIndexCounter = 0;

              for (let postIndex = 0; postIndex < postState.posts.length; postIndex++) {
                  const post = postState.posts[postIndex];
                  const content = await processSchedulePostContent(post, tempPostId, imageIndexCounter, SCHEDULE_THUMB_INDEX_BASE + postIndex);

                  if (content.hasImages) hasAnyImages = true;
                  if (post.images?.length) imageIndexCounter += post.images.length;

                  threadPosts.push({
                      text: content.text,
                      facets: content.facets,
                      langs: content.langs,
                      labels: content.labels,
                      images: content.images,
                      external: content.external,
                      quotePost: content.quotePost,
                  });
              }

              postData = {
                  text: '',
                  threadPosts,
                  imagePostId: hasAnyImages ? tempPostId : undefined,
              };
          } else {
              const content = await processSchedulePostContent(firstPost, tempPostId, 0, SCHEDULE_THUMB_INDEX_BASE);
              hasAnyImages = content.hasImages;

              postData = {
                  text: content.text,
                  facets: content.facets,
                  langs: content.langs,
                  labels: content.labels,
                  images: content.images,
                  imagePostId: hasAnyImages ? tempPostId : undefined,
                  external: content.external,
                  quotePost: content.quotePost,
              };
          }

          applyReplyRef(postData, firstPost.replyRef);
          applyGates(postData, firstPost);

          const result = await createScheduledPost(_agent, postData, scheduledAt);
          if (!result) {
              throw new Error('Failed to create scheduled post');
          }

          isPublishing = false;
          isScheduleSubmitting = false;
          isScheduleModalOpen = false;
          toast.success($_('schedule_success'), { duration: 3000 });

          if (!publishState.pinned) {
              onClose();
          }
          postState.clearPosts();

          if (publishState.pinned) {
              await tick();
              editor?.focus();
          }
      } catch (e) {
          isPublishing = false;
          isScheduleSubmitting = false;
          console.error(e);
          toast.error($_('schedule_error') + ': ' + e, { duration: 5000 });
      }
  }
</script>

{#if (isMobile ? publishState.show && isMobilePopState : publishState.show)}
  <button class="publish-toggle publish-toggle--close" aria-label="Close post composer." class:publish-toggle--vk={!$settings.design?.mobilePostLayoutTop} class:publish-toggle--mobileV2={$settings.design?.mobileNewUi} onclick={onClose}>
    <X size="24" color="var(--on-accent, var(--bg-color-1))"></X>
  </button>
{:else}
  <button class="publish-toggle" aria-label="Open post composer." class:publish-toggle--mobileV2={$settings.design?.mobileNewUi} onclick={handleOpen}>
    <Pencil size="22" color="var(--on-accent, var(--bg-color-1))"></Pencil>
  </button>
{/if}

<section class="publish-group"
         class:publish-group--expanded={isMobile ? publishState.show && isMobilePopState : publishState.show}
         class:publish-group--left={publishState.layout === 'left'}
         class:publish-group--bottom={publishState.layout === 'bottom'}
         class:publish-group--popup={publishState.layout === 'popup'}
         class:vk-publish-group={!$settings.design?.mobilePostLayoutTop}
         class:publish-mobile-top={$settings?.design?.mobilePostLayoutTop}
         bind:this={groupEl}
>
  {#if (publishState.layout === 'popup')}
    <div class="publish-bg-close" onclick={onClose} aria-hidden="true"></div>
  {/if}

  <div class="publish-wrap">
    <div class="publish-header">
      <button class="editor-menu-button" onclick={() => {publishState.pinned = !publishState.pinned}} aria-label="Pin">
        {#if publishState.pinned}
          <Pin size="20" color="var(--text-color-1)"></Pin>
        {:else}
          <PinOff size="20" color="var(--text-color-1)"></PinOff>
        {/if}
      </button>

      <button class="editor-menu-button" onclick={() => {isConfigOpen = !isConfigOpen}}>
        <Settings2 size="20" color="var(--text-color-1)"></Settings2>
      </button>

      {#if (canSaveDraft)}
        <button class="publish-draft-button publish-save-draft" onclick={saveDraft} disabled={postState.posts.length > 1 || !_agent}>{$_('drafts_save')}</button>
      {:else}
        <button class="publish-draft-button publish-view-draft" onclick={openDraft} disabled={postState.posts.length > 1 || !_agent || !!postState.editing}>{$_('drafts')}</button>
      {/if}

      <button class="publish-schedule-button publish-schedule-button--top" onclick={() => {isScheduleModalOpen = true}} disabled={isEnabled || !_agent || isLongPost || !!postState.editing || postState.posts.some(p => p.video || p.whisper)} aria-label={$_('schedule_button')}>
        <CalendarClock size="20"></CalendarClock>
      </button>

      <button class="publish-sp-close" onclick={onClose} aria-label="Close.">
        <X color="var(--primary-color)"></X>
      </button>

      <button class="publish-submit-button publish-submit-button--top" onclick={publishAll} disabled={isEnabled || !_agent} title={isLongPost ? $_('chotto_post_long') : undefined} aria-label={isLongPost ? $_('chotto_post_long') : undefined}>
        {@render submitLabel()}
      </button>
    </div>

    {#each postState.posts as post, index (post)}
      <div class="publish-item-wrap" data-index={index}>
        {#if (index > 0)}
          <button class="publish-item-delete" onclick={() => {applyDeleteThread(index)}} aria-label="delete">
            <X size="20"></X>
          </button>
        {/if}

        {#if (index === postState.index)}
          {#await import('$lib/components/editor/PublishMain.svelte') then { default: PublishMain }}
            <PublishMain
                    {index}
                    bind:_agent={_agent}
                    onadd={applyAddThread}
                    onpublish={publishAll}
                    bind:editor={editor}
                    bind:isEnabled={isEnabled}
                    bind:isLongPost={isLongPost}
                    {submitArea}
            >
            </PublishMain>
          {/await}
        {:else}
          <PublishPool {post} {index} bind:_agent={_agent} onchange={applyChangeThread} isEnabled={isPublishing}></PublishPool>
        {/if}
      </div>
    {/each}
  </div>

  {#if (isDraftModalOpen)}
    <DraftModal {_agent} onuse={handleDraftUse} onclose={() => {isDraftModalOpen = false}}></DraftModal>
  {/if}

  {#if (isConfigOpen)}
    <PublishConfigModal onclose={() => {isConfigOpen = false}}></PublishConfigModal>
  {/if}

  {#if (chottoDialog)}
    <ChottoPublishDialog authorizeUrl={chottoDialog.authorizeUrl} preview={chottoDialog.preview} recheck={isMochottConnected} onsettle={chottoDialog.settle}></ChottoPublishDialog>
  {/if}

  {#if (isScheduleModalOpen)}
    <ScheduleModal
      {_agent}
      onclose={() => { if (!isScheduleSubmitting) isScheduleModalOpen = false; }}
      onschedule={handleSchedulePost}
      isSubmitting={isScheduleSubmitting}
    ></ScheduleModal>
  {/if}
</section>

{#snippet submitArea()}
  <button class="publish-submit-button publish-submit-button--bottom" onclick={publishAll} disabled={isEnabled || !_agent} title={isLongPost ? $_('chotto_post_long') : undefined} aria-label={isLongPost ? $_('chotto_post_long') : undefined}>
    {@render submitLabel()}
  </button>
{/snippet}

{#snippet submitLabel()}
  {#if postState.editing}
    {$_('save_button')}
  {:else if isLongPost}
    <span class="publish-submit-button__long">{$_('publish_button_send')}<Plus size="16" strokeWidth={3} aria-hidden="true"></Plus></span>
  {:else}
    {$_('publish_button_send')}
  {/if}
{/snippet}

<style lang="postcss">
    .publish-toggle {
        display: flex;
        position: fixed;
        right: 16px;
        bottom: calc(16px + var(--safe-area-bottom));
        width: 52px;
        height: 52px;
        border-radius: var(--radius-overlay, 16px);
        background: var(--publish-toggle-bg, var(--primary-color));
        box-shadow: var(--publish-toggle-box-shadow, none);
        align-items: center;
        justify-content: center;
        z-index: 2001;
        pointer-events: auto;

        @media (max-width: 767px) {
            display: flex;
            bottom: calc(var(--bar-bottom-height, 56px) + 8px + var(--safe-area-bottom));
        }

        &--vk {
            @media (max-width: 767px) {
                display: none;
            }
        }

        &--hidden {
            @media (max-width: 767px) {
                opacity: 0;
                visibility: hidden;
            }
        }

        &--mobileV2 {
            @media (max-width: 767px) {
                width: 48px;
                height: 48px;
                bottom: calc(var(--bar-bottom-height, 56px) + 56px + var(--visual-viewport-height, 0px) + var(--safe-area-bottom));
            }
        }
    }

    .publish-header {
        max-width: 740px;
        margin: 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 12px 16px;

        @media (max-width: 767px) {
            padding: 12px 12px 8px;
        }
    }

    .publish-submit-button {
        z-index: 12;
        min-width: 72px;
        border-radius: var(--radius-control, var(--border-radius-3));
        background: var(--publish-post-button-bg-color);
        color: var(--publish-post-button-color);
        border: var(--publish-post-button-border);
        box-shadow: var(--publish-post-button-box-shadow);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-direction: column;
        font-size: 14px;
        letter-spacing: .05em;
        font-weight: bold;
        gap: 0;
        white-space: nowrap;
        padding: 0 8px;

        &--top {
          height: 32px;
        }

        &:disabled {
          opacity: .6;
        }

        &--hide {
          @media (max-width: 767px) {
            display: none;
          }
        }

      &--bottom {
        @media (min-width: 768px) {
          display: none;
        }
      }

      &__long {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      &--top {
        @media (max-width: 767px) {
          display: none;
        }
      }

        @media (max-width: 767px) {
            order: 3;
        }
    }

    .publish-mobile-top {
      @media (max-width: 767px) {
        .publish-submit-button--bottom {
          display: none;
        }

        .publish-submit-button--top {
          display: flex !important;
        }
      }
    }

    .publish-draft-button {
        position: relative;
        height: 30px;
        border-radius: var(--radius-control, 4px);
        z-index: 12;
        color: var(--primary-color);
        font-weight: bold;
        padding: 5px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        letter-spacing: .025em;
        gap: 5px;
        white-space: nowrap;
        margin-left: auto;

        &:hover {
            opacity: .7;
        }

        &:disabled {
            color: var(--border-color-1);

            &:hover {
                opacity: 1;
            }
        }
    }

    .publish-schedule-button {
        z-index: 12;
        height: 30px;
        width: 30px;
        border-radius: var(--radius-control, var(--border-radius-2));
        background-color: var(--publish-schedule-button-bg-color, var(--bg-color-1));
        color: var(--publish-tool-button-color);
        display: flex;
        align-items: center;
        justify-content: center;

        &:hover:not(:disabled) {
            opacity: .8;
        }

        &:disabled {
            opacity: .5;
            cursor: not-allowed;
        }
    }

    .publish-sp-close {
        height: 30px;
        width: 30px;
        display: none;
        place-content: center;

        @media (min-width: 768px) {
            display: none;
        }
    }

    .publish-item-wrap {
        position: relative;
    }

    .publish-item-delete {
        position: absolute;
        right: 4px;
        top: 4px;
        z-index: 1;
    }

    .publish-bg-close {
        position: fixed;
        inset: 0;
        cursor: pointer;
        z-index: -1;

        @media (max-width: 767px) {
            display: none;
        }
    }
</style>