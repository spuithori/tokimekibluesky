<script lang="ts">
    import {_} from "tokimeki-i18n";
    import Heart from '@lucide/svelte/icons/heart';
    import Repeat2 from '@lucide/svelte/icons/repeat-2';
    import Star from '@lucide/svelte/icons/star';
    import Pencil from '@lucide/svelte/icons/pencil';
    import ChevronUp from '@lucide/svelte/icons/chevron-up';
    import ChevronDown from '@lucide/svelte/icons/chevron-down';
    import Avatar from "../../../routes/(app)/Avatar.svelte";
    import ProfileCardWrapper from "../../../routes/(app)/ProfileCardWrapper.svelte";
    import {getReasonText} from "$lib/components/notification/notificationUtil";
    import {getViewImages, getRecordImages, hasGalleryImages} from "$lib/components/post/embedImages";
    import Images from "../../../routes/(app)/Images.svelte";
    import LikesModal from "$lib/components/thread/LikesModal.svelte";
    import RepostsModal from "$lib/components/thread/RepostsModal.svelte";
    import {settings} from "$lib/stores";
    import FeedEmbed from "$lib/components/feeds/FeedEmbed.svelte";
    import {createThreadOpener} from "$lib/components/thread/threadNav";
    import {profileHintState} from "$lib/classes/profileHintState.svelte";
    import { getNextUpdateDelay } from "../post/timelineUtil";
    import { relativeTimeClock } from "../post/relativeTimeClock";
    import { intlRelativeTimeFormatState } from "$lib/classes/intlRelativeTimeFormatState.svelte";
    import Tooltip from "../ui/Tooltip.svelte";
    import { formatDate } from "$lib/dateFormat";

    let { item, post, _agent } = $props();

    const openThread = createThreadOpener();

    let isLikesOpen = $state(false);
    let isRepostsOpen = $state(false);
    let isAvatarExpended = $state(false);
    let displayedNotifications = $derived(isAvatarExpended ? item.notifications : item.notifications.slice(0, 11));

    const relativeTime = $derived.by(() => {
        const date = new Date(item.latestIndexedAt);
        if (getNextUpdateDelay(date) !== null) {
            relativeTimeClock.now;
        }
        return intlRelativeTimeFormatState.format({ laterDate: date });
    });

    function handleClick() {
        if (item.reason === 'like') {
            isLikesOpen = true;
        }

        if (item.reason === 'repost') {
            isRepostsOpen = true;
        }
    }

    function handlePostClick(e) {
        e.preventDefault();
        openThread({post: post}, _agent);
    }
</script>

<article class="notifications-item notifications-item--reaction notifications-item--{item.reason}" data-aturi={item.uri} data-aturi-subject={item.reasonSubject}>
    <div class="notification-column">
        <div class="notification-column__icons">
            {#if (item.reason === 'repost' || item.reason === 'repost-via-repost')}
                <button class="notification-icon notification-icon--repost" onclick={handleClick}>
                    <Repeat2 color="var(--timeline-reaction-reposted-icon-color)" size="18"></Repeat2>
                </button>
            {/if}

            {#if (item.reason === 'like' || item.reason === 'like-via-repost')}
                <button class="notification-icon notification-icon--like" onclick={handleClick}>
                    {#if ($settings?.design?.reactionMode === 'superstar')}
                        <Star color="var(--timeline-reaction-liked-icon-color)" size="18"></Star>
                    {:else}
                        <Heart color="var(--timeline-reaction-liked-icon-color)" size="18"></Heart>
                    {/if}
                </button>
            {/if}

            {#if (item.reason === 'subscribed-post')}
                <button class="notification-icon notification-icon--post" onclick={handleClick}>
                    <Pencil color="var(--primary-color)" size="16"></Pencil>
                </button>
            {/if}
        </div>

        <div class="notification-column__content">
            <div class="notification-authors">
                {#each displayedNotifications as notification (notification)}
                    <div class="notification-author">
                        <Avatar href="/profile/{ notification.author.did }" avatar={notification.author.avatar} handle={notification.author.handle} {_agent} profile={notification.author}></Avatar>
                    </div>
                {/each}

                {#if (item.notifications.length > 11)}
                    <button class="notification-author-more" onclick={() => {isAvatarExpended = !isAvatarExpended}}>
                        {#if (isAvatarExpended)}
                            <ChevronUp size="18" color="var(--text-color-1)"></ChevronUp>
                        {:else}
                            <ChevronDown size="18" color="var(--text-color-1)"></ChevronDown>
                        {/if}
                    </button>
                {/if}
            </div>

            <div class="notifications-item__heading">
                <h2 class="notifications-item__title">
                    <span class="notifications-item__name">
                    <ProfileCardWrapper handle={item.notifications[0].author.handle} {_agent}>
                        <a class="notifications-item__link" href="/profile/{item.notifications[0].author.did}" onclick={() => {profileHintState.set(item.notifications[0].author)}}>{item.notifications[0].author.displayName || item.notifications[0].author.handle}</a>
                    </ProfileCardWrapper>
                    </span> {$_(getReasonText(item.notifications.length === 1 ? item.reason : item.reason + '_multiple'))}
                </h2>

                <div class="notifications-item__date">
                    <Tooltip>
                        {#snippet ref()}
                            {#if $settings?.design.absoluteTime}
                                {formatDate(new Date(item.latestIndexedAt), $settings.design?.datetimeFormat)}
                            {:else}
                                {relativeTime}
                            {/if}
                        {/snippet}
                        {#snippet content()}
                            <span aria-hidden="true">{formatDate(new Date(item.latestIndexedAt), "yyyy-MM-dd HH:mm:ss")}</span>
                        {/snippet}
                    </Tooltip>
                </div>
            </div>

            {#if (post)}
                <div class="notifications-item__content">
                    <p><a href="{'/profile/' + post.author.handle + '/post/' + post.uri.split('/').slice(-1)[0]}" onclick={handlePostClick}>{post.record.text}</a></p>
                </div>

                {#if (hasGalleryImages(post?.embed) && post?.embed)}
                    <div class="notifications-item-images">
                        <Images images={getViewImages(post.embed)} blobs={getRecordImages(post.record.embed)} did={post.author.did} notification></Images>
                    </div>
                {/if}
            {:else}
                {#if item.notifications[0].reasonSubject.includes('app.bsky.feed.generator')}
                    <div class="notifications-item__feed">
                        <FeedEmbed {_agent} feedUri={item.notifications[0].reasonSubject}></FeedEmbed>
                    </div>
                {/if}
            {/if}
        </div>
    </div>
</article>

{#if isLikesOpen}
    <LikesModal uri={post.uri} onclose={() => {isLikesOpen = false}} {_agent}></LikesModal>
{/if}

{#if isRepostsOpen}
    <RepostsModal uri={post.uri} onclose={() => {isRepostsOpen = false}} {_agent}></RepostsModal>
{/if}

<style lang="postcss">
    .notification-authors {
        display: grid;
        grid-template-columns: repeat(auto-fill, 30px);
        gap: 4px;
        margin-bottom: 8px;
    }

    .notification-author-more {
        width: 30px;
        height: 30px;
        background-color: var(--border-color-2);
        border-radius: var(--avatar-border-radius, 50%);
        display: grid;
        place-content: center;
    }

    .notification-icon {
        width: 30px;
        height: 30px;
        border-radius: var(--radius-round, 50%);
        display: grid;
        place-content: center;
        transition: opacity .25s ease-in-out;
        position: relative;

        &::before {
            content: '';
            display: block;
            position: absolute;
            inset: 0;
            border-radius: var(--radius-round, 50%);
            background-color: var(--primary-color);
            opacity: .05;
            z-index: 1;
        }

        &--repost {
            &::before {
                background-color: var(--timeline-reaction-reposted-icon-color);
            }
        }

        &--like {
            &::before {
                background-color: var(--timeline-reaction-liked-icon-color);
            }
        }

        &:hover {
            opacity: .8;
        }
    }

    .notifications-item-images {
        margin-top: 8px;
    }
</style>
