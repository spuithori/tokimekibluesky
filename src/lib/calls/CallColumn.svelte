<script lang="ts">
    import { untrack, type Snippet } from 'svelte';
    import { _ } from 'tokimeki-i18n';
    import type { Agent } from '$lib/agent';
    import { settingsStore } from '$lib/settings/settings.svelte';
    import CallConsent from './CallConsent.svelte';

    let { _agent, account }: { _agent: Agent; account?: Snippet } = $props();

    const enabled = $derived(settingsStore.calls.accounts.includes(_agent.did()));
    let consenting = $state(false);
    const panel = import('./CallPanel.svelte');
    const resumed = untrack(() => (enabled ? null : import('./runtime.svelte').then(({ calls }) => calls.resume(_agent))));
</script>

{#await resumed}
    <p class="call-pending">{$_('call_connecting')}</p>
{:then}
    {#if enabled && !consenting}
        {#await panel then { default: CallPanel }}
            <CallPanel {_agent} {account} ondisable={() => (consenting = true)}></CallPanel>
        {/await}
    {:else}
        <CallConsent {_agent} {account} onbegin={() => (consenting = true)} ondone={() => (consenting = false)}></CallConsent>
    {/if}
{/await}

<style lang="postcss">
    .call-pending {
        padding: 16px;
        font-size: 12.5px;
        line-height: 1.5;
        color: var(--text-color-3);
    }
</style>
