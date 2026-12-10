<script lang="ts">
    import { untrack } from 'svelte';
    import { _ } from 'tokimeki-i18n';
    import Phone from '@lucide/svelte/icons/phone';
    import type { Agent } from '$lib/agent';
    import { settingsStore } from '$lib/settings/settings.svelte';
    import Modal from '$lib/components/ui/Modal.svelte';
    import CallConsent from './CallConsent.svelte';
    import { loadCallHost } from './load';

    type Runtime = typeof import('./runtime.svelte');

    interface Props {
        _agent: Agent;
        dids: string[];
        variant?: 'heading' | 'chat';
    }

    let { _agent, dids, variant = 'heading' }: Props = $props();

    let runtime = $state.raw<Runtime | null>(null);
    let consenting = $state(false);
    let checking = $state(false);

    const enabled = $derived(settingsStore.calls.accounts.includes(_agent.did()));
    const callme = $derived(dids.length === 1 && runtime?.calls.sessions.get(_agent.did())?.of(dids[0])?.state === 'callme');

    async function load() {
        const module = await import('./runtime.svelte');
        const opened = module.calls.open(_agent);
        if (dids.length === 1) opened?.watch(dids[0]);
        runtime = module;
        return module;
    }

    if (untrack(() => enabled)) load();

    async function press() {
        if (checking) return;
        if (!enabled) {
            checking = true;
            const { calls } = await import('./runtime.svelte');
            if (!(await calls.resume(_agent))) {
                checking = false;
                consenting = true;
                return;
            }
        }
        await begin();
    }

    async function begin() {
        consenting = false;
        checking = true;
        try {
            const [{ calls }] = await Promise.all([load(), loadCallHost()]);
            await calls.call(_agent, dids);
        } finally {
            checking = false;
        }
    }
</script>

<button class="call-entry call-entry--{variant}" class:call-entry--callme={callme} aria-label={$_('call_start')} disabled={checking} onclick={press}>
    <Phone size={variant === 'chat' ? 18 : 20} color={callme ? 'var(--on-accent, var(--bg-color-1))' : 'var(--text-color-1)'}></Phone>
</button>

{#if consenting}
    <Modal title={$_('call_consent_title')} size="small" onclose={() => (consenting = false)}>
        <CallConsent {_agent} plain ondone={begin}></CallConsent>
    </Modal>
{/if}

<style lang="postcss">
    .call-entry {
        width: 36px;
        height: 36px;
        flex: none;
        display: grid;
        place-content: center;
        border-radius: var(--radius-round, 50%);
        background-color: var(--bg-color-2);
        transition: background-color var(--motion-duration-hover, .2s) var(--motion-easing-hover, ease-in-out);

        &:hover {
            background-color: var(--state-hover, var(--border-color-1));
        }

        &--chat {
            width: 32px;
            height: 32px;
            position: relative;
            top: 2px;
            margin-right: 29px;
        }

        &:disabled {
            opacity: .5;
        }

        &--callme,
        &--callme:hover {
            background-color: var(--primary-color);
        }
    }
</style>
