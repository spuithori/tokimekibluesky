<script lang="ts">
    import type { Snippet } from 'svelte';
    import { _ } from 'tokimeki-i18n';
    import type { AllowIncoming } from '@bluelines-stream/sdk';
    import type { Agent } from '$lib/agent';
    import { ALLOW_CHOICES } from './constants';
    import type { CallSession } from './runtime.svelte';

    interface Props {
        _agent: Agent;
        plain?: boolean;
        account?: Snippet;
        onbegin?: () => void;
        ondone: () => void;
    }

    let { _agent, plain = false, account, onbegin, ondone }: Props = $props();

    const uid = $props.id();

    let busy = $state(false);
    let session = $state.raw<CallSession | null>(null);
    let chosen = $state<AllowIncoming | null>(null);
    const allow = $derived(chosen ?? session?.self?.allowIncoming ?? 'following-or-follower');

    async function agree() {
        busy = true;
        onbegin?.();
        const { calls } = await import('./runtime.svelte');
        session = await calls.enable(_agent);
        busy = false;
    }

    async function start() {
        if (session && chosen && chosen !== session.self?.allowIncoming) {
            busy = true;
            await session.setAllowIncoming(chosen);
            busy = false;
        }
        ondone();
    }
</script>

<div class="call-consent" class:call-consent--plain={plain}>
    {#if session}
        <p class="call-consent__title">{$_('call_allow_title')}</p>

        <div class="call-consent__choices">
            {#each ALLOW_CHOICES as choice (choice)}
                <div class="radio radio--boxed">
                    <input type="radio" id="{uid}-{choice}" name="{uid}-allow" checked={allow === choice} onchange={() => (chosen = choice)} />
                    <label for="{uid}-{choice}">
                        <span class="radio__ui"></span>
                        {$_(`call_allow_${choice}`)}
                    </label>
                </div>
            {/each}
        </div>

        <button class="button button--sm" disabled={busy} onclick={start}>{$_('call_allow_start')}</button>
    {:else}
        {#if !plain}
            <div class="call-consent__head">
                {@render account?.()}
                <p class="call-consent__title">{$_('call_consent_title')}</p>
            </div>
        {/if}
        <p class="call-consent__text">{$_('call_consent_text')}</p>
        <p class="call-consent__text">{$_('call_consent_public')}</p>
        <p class="call-consent__text">{$_('call_consent_stop')}</p>

        <p class="call-consent__links">
            <a href="https://bluelines.stream/terms" target="_blank" rel="noopener noreferrer">{$_('call_consent_terms')}</a>
            <a href="https://bluelines.stream/privacy" target="_blank" rel="noopener noreferrer">{$_('call_consent_privacy')}</a>
        </p>

        <button class="button button--sm" disabled={busy} onclick={agree}>{$_('call_consent_agree')}</button>
    {/if}
</div>

<style lang="postcss">
    .call-consent {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
        padding: 16px;
        color: var(--text-color-1);

        &--plain {
            padding: 0;
        }

        &__head {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        &__title {
            font-size: 15px;
            font-weight: bold;
            line-height: 1.4;
        }

        &__text {
            font-size: 14px;
            line-height: 1.7;
        }

        &__links {
            display: flex;
            flex-wrap: wrap;
            gap: 4px 16px;
            font-size: 14px;

            a {
                color: var(--primary-color);
                text-decoration: underline;
            }
        }

        &__choices {
            display: flex;
            flex-direction: column;
            gap: 8px;
            align-self: stretch;
        }
    }
</style>
