<script lang="ts">
    import { untrack, type Snippet } from 'svelte';
    import type { Agent } from '$lib/agent';
    import { settingsStore } from '$lib/settings/settings.svelte';
    import CallConsent from './CallConsent.svelte';

    let { _agent, account }: { _agent: Agent; account?: Snippet } = $props();

    const enabled = $derived(settingsStore.calls.accounts.includes(_agent.did()));
    let consenting = $state(false);
    const resumed = untrack(() => (enabled ? null : import('./runtime.svelte').then(({ calls }) => calls.resume(_agent))));
</script>

{#await resumed then _}
    {#if enabled && !consenting}
        {#await import('./CallPanel.svelte') then { default: CallPanel }}
            <CallPanel {_agent} {account} ondisable={() => (consenting = true)}></CallPanel>
        {/await}
    {:else}
        <CallConsent {_agent} {account} onbegin={() => (consenting = true)} ondone={() => (consenting = false)}></CallConsent>
    {/if}
{/await}
