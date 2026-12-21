<script lang="ts">
    import {settings} from "$lib/stores";
    import {_} from "tokimeki-i18n";
    import {profileHintState} from "$lib/classes/profileHintState.svelte";
    import Avatar from "../../../routes/(app)/Avatar.svelte";
    import ProfileCardWrapper from "../../../routes/(app)/ProfileCardWrapper.svelte";
    import UserItem from "../../../routes/(app)/profile/[handle]/UserItem.svelte";
    import { formatDate } from "$lib/dateFormat";
    import { getNextUpdateDelay } from "../post/timelineUtil";
    import { relativeTimeClock } from "../post/relativeTimeClock";
    import { intlRelativeTimeFormatState } from "$lib/classes/intlRelativeTimeFormatState.svelte";
    import Tooltip from "../ui/Tooltip.svelte";
    let { item, _agent } = $props();

    const relativeTime = $derived.by(() => {
        const date = new Date(item.indexedAt);
        if (getNextUpdateDelay(date) !== null) {
            relativeTimeClock.now;
        }
        return intlRelativeTimeFormatState.format({ laterDate: date });
    });
</script>

<article class="notifications-item notifications-item--follow" data-aturi={item.uri}>
    <div class="notifications-item__avatar">
        {#if $settings?.design.postsLayout !== 'minimum'}
            <Avatar href="/profile/{ item.author.handle }" avatar={item.author.avatar}
                    handle={item.author.handle} profile={item.author} {_agent}></Avatar>
        {/if}
    </div>

    <div class="notifications-item__contents">
        <div class="notifications-item__heading">
            <h2 class="notifications-item__title">
                    <span class="notifications-item__name">
                    <ProfileCardWrapper handle="{item.author.handle}" {_agent}>
                        <a class="notifications-item__link" href="/profile/{item.author.handle}" onclick={() => {profileHintState.set(item.author)}}>{item.author.displayName || item.author.handle}</a>
                    </ProfileCardWrapper>
                    </span> {$_('followed_you')}
            </h2>

            <div class="notifications-item__date">
                <Tooltip>
                    {#snippet ref()}
                        {#if $settings?.design.absoluteTime}
                            {formatDate(new Date(item.indexedAt), $settings.design?.datetimeFormat)}
                        {:else}
                            {relativeTime}
                        {/if}
                    {/snippet}
                    {#snippet content()}
                        <span aria-hidden="true">{formatDate(new Date(item.indexedAt), "yyyy-MM-dd HH:mm:ss")}</span>
                    {/snippet}
                </Tooltip>
            </div>
        </div>

        {#if (item.author.description)}
            <p class="notifications-item__description">{item.author.description}</p>
        {/if}

        <div class="notifications-item__buttons">
            <UserItem user={item.author} layout={'notification'} {_agent}></UserItem>
        </div>
    </div>
</article>
