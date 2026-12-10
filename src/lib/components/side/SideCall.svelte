<script lang="ts">
    import { agent, agents } from '$lib/stores';
    import type { Agent } from '$lib/agent';
    import AvatarAgentsSelector from '$lib/components/acp/AvatarAgentsSelector.svelte';
    import { loadCallColumn } from '$lib/calls/load';

    let _agent = $state.raw<Agent>($agent);
</script>

{#snippet account()}
    {#if $agents.size > 1}
        <div class="side-call-account">
            <AvatarAgentsSelector {_agent} onselect={(selected: Agent) => (_agent = selected)}></AvatarAgentsSelector>
        </div>
    {/if}
{/snippet}

{#await loadCallColumn() then { default: CallColumn }}
    {#key _agent.did()}
        <CallColumn {_agent} {account}></CallColumn>
    {/key}
{/await}

<style lang="postcss">
    .side-call-account {
        width: 36px;
        height: 36px;
        flex: none;
    }
</style>
