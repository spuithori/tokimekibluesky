<script lang="ts">
    import { _ } from 'tokimeki-i18n';
    import type { HTMLAttributes } from 'svelte/elements';
    import Phone from '@lucide/svelte/icons/phone';
    import CallAvatar from './CallAvatar.svelte';
    import CallCard from './CallCard.svelte';

    interface Props extends HTMLAttributes<HTMLDivElement> {
        src?: string;
        name: string;
        handle: string;
        kind: string;
        to?: string;
        center?: boolean;
        switching?: boolean;
        ondecline?: () => void;
        onanswer?: () => void;
    }

    let { src, name, handle, kind, to, center = false, switching = false, ondecline, onanswer, ...rest }: Props = $props();
</script>

<CallCard {center} {...rest}>
    <div class="call-card__caller">
        <CallAvatar {src} size={center ? 96 : 44} halo="ringing"></CallAvatar>
        <span class="call-card__who">
            <span class="call-card__name call-card__name--lg">{name}</span>
            <span class="call-card__sub">
                <span>{handle}</span>
                <span class="call-card__kind">{kind}</span>
            </span>

            {#if to}
                <span class="call-card__sub">{to}</span>
            {/if}
        </span>
    </div>

    <div class="call-card__actions">
        <button class="call-card__action call-card__action--decline" onclick={ondecline}>{$_('call_decline')}</button>
        <button class="call-card__action call-card__action--answer" onclick={onanswer}>
            {#if switching}
                {$_('call_switch')}
            {:else}
                <Phone size={center ? 20 : 16} color="var(--on-accent, var(--bg-color-1))"></Phone>
                {$_('call_answer')}
            {/if}
        </button>
    </div>
</CallCard>

<style lang="postcss">
    .call-card {
        &__caller {
            display: flex;
            align-items: center;
            gap: 12px;
            min-width: 0;
        }

        &__name--lg {
            font-size: 15px;
        }

        &__actions {
            display: flex;
            gap: 8px;
        }

        &__action {
            flex: 1;
            height: 40px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 0 12px;
            border-radius: var(--radius-control, 8px);
            font-size: 14px;
            font-weight: bold;
            white-space: nowrap;

            @media (max-width: 767px) {
                height: 48px;
                font-size: 15px;
            }

            &--decline {
                color: var(--danger-color);
                background-color: var(--bg-color-2);
            }

            &--answer {
                color: var(--on-accent, var(--bg-color-1));
                background-color: var(--primary-color);
            }
        }
    }

    :global(.call-card--center) {
        .call-card__caller {
            flex-direction: column;
            gap: 18px;
            text-align: center;
        }

        .call-card__who {
            flex: none;
            max-width: 100%;
            align-items: center;
            gap: 2px;
        }

        .call-card__name {
            font-size: 22px;
            white-space: normal;
            overflow-wrap: anywhere;
        }

        .call-card__sub {
            font-size: 14px;
            white-space: normal;
            overflow-wrap: anywhere;
        }

        .call-card__kind {
            display: block;
        }

        .call-card__actions {
            gap: 12px;
        }

        .call-card__action {
            height: 56px;
            gap: 8px;
            font-size: 16px;
        }
    }
</style>
