<script lang="ts">
    import { untrack } from 'svelte';
    import { _ } from 'tokimeki-i18n';
    import type { Agent } from '$lib/agent';
    import { calls } from './runtime.svelte';

    interface Props {
        _agent: Agent;
        did: string;
    }

    let { _agent, did }: Props = $props();

    untrack(() => calls.open(_agent)?.watch(did));

    const entry = $derived(calls.sessions.get(_agent.did())?.of(did));
</script>

{#if entry?.state === 'callme'}
    <p class="profile-call-status">
        <span class="profile-call-status__label">
            <span class="profile-call-status__dot"></span>
            {$_('call_mode_callme')}
        </span>

        {#if entry.note}
            <span>{entry.note}</span>
        {/if}
    </p>
{/if}

<style lang="postcss">
    .profile-call-status {
        margin-top: 4px;
        font-size: 13px;
        line-height: 21px;
        color: var(--text-color-1);
        overflow-wrap: anywhere;

        &__label {
            margin-right: 6px;
            font-weight: bold;
            color: var(--primary-color);
            white-space: nowrap;
        }

        &__dot {
            display: inline-block;
            width: 8px;
            height: 8px;
            margin-right: 4px;
            border-radius: 50%;
            background-color: var(--primary-color);
        }
    }
</style>
