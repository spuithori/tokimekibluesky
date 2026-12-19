<script lang="ts">
    import type { Component } from 'svelte';
    import type { Attachment } from 'svelte/attachments';
    import { _ } from 'tokimeki-i18n';
    import X from '@lucide/svelte/icons/x';
    import { overlayScale } from '$lib/theme/motion';
    import { announceState } from './announceState.svelte';
    import type { Announcement } from './registry';

    interface Props {
        announcement: Announcement;
        Hero: Component;
    }

    let { announcement, Hero }: Props = $props();

    const show: Attachment<HTMLDialogElement> = (node) => {
        node.showModal();
        node.focus();
    };

    function start() {
        const { action } = announcement;
        announceState.dismiss();
        action();
    }
</script>

<dialog
    class="announce"
    tabindex="-1"
    aria-labelledby="announce-title"
    in:overlayScale={{ duration: 250, opacity: 0, start: 0.98 }}
    onclose={() => announceState.dismiss()}
    {@attach show}
>
    <div class="announce__inner">
        <div class="announce__hero" inert aria-hidden="true">
            <Hero></Hero>
        </div>

        <div class="announce__body">
            <p class="announce__label">{$_('announce_label')}</p>
            <h2 class="announce__title" id="announce-title">{$_(`announce_${announcement.id}_title`)}</h2>
            <p class="announce__text">{$_(`announce_${announcement.id}_body`)}</p>
            <button class="button announce__cta" type="button" onclick={start}>{$_(`announce_${announcement.id}_cta`)}</button>
        </div>
    </div>

    <button class="announce__close" type="button" aria-label={$_('close')} onclick={() => announceState.dismiss()}>
        <X size={18}></X>
    </button>
</dialog>

<style lang="postcss">
    .announce {
        width: 400px;
        max-width: 94vw;
        margin: auto;
        padding: 0;
        overflow: hidden;
        border: none;
        border-radius: var(--radius-overlay, var(--border-radius-6));
        background: var(--surface-overlay, var(--bg-color-1));
        color: var(--text-color-1);
        outline: none;

        &::backdrop {
            background-color: var(--scrim, rgba(0, 0, 0, .6));
        }

        &::before {
            content: '';
            position: absolute;
            inset: 0;
            z-index: -1;
            border-radius: inherit;
            backdrop-filter: var(--surface-overlay-backdrop-filter, none);
            pointer-events: none;
        }

        &__inner {
            max-height: 90dvh;
            overflow-y: auto;
            overscroll-behavior-y: contain;
        }

        &__hero {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            justify-items: center;
            padding: 44px 24px 32px;
            overflow: hidden;
            background-color: var(--bg-color-2);

            @media (max-width: 767px) {
                justify-items: stretch;
            }

            @media (max-height: 600px) {
                padding-bottom: 12px;
            }
        }

        &__body {
            padding: 24px;

            @media (max-height: 600px) {
                padding-block: 16px;
            }
        }

        &__label {
            width: fit-content;
            margin: 0 0 10px;
            padding: 3px 8px;
            font-size: 11px;
            font-weight: 700;
            line-height: 1.4;
            letter-spacing: .08em;
            color: var(--primary-color);
            background-color: color-mix(in srgb, var(--primary-color) 12%, transparent);
            border-radius: var(--radius-control, 6px);
        }

        &__title {
            margin: 0 0 8px;
            font-size: 20px;
            font-weight: 700;
            line-height: 1.35;
            text-wrap: balance;
        }

        &__text {
            margin: 0 0 20px;
            font-size: 14px;
            line-height: 1.7;
            color: var(--text-color-2);
            text-wrap: pretty;
        }

        &__cta {
            width: 100%;
        }

        &__close {
            position: absolute;
            top: 10px;
            right: 10px;
            display: grid;
            place-content: center;
            width: 32px;
            height: 32px;
            color: var(--text-color-1);
            background-color: color-mix(in srgb, var(--bg-color-1) 72%, transparent);
            border-radius: 50%;
            backdrop-filter: blur(6px);

            &:hover {
                background-color: var(--state-hover, var(--bg-color-1));
            }

            &:focus-visible {
                outline: 2px solid var(--primary-color);
                outline-offset: 2px;
            }
        }
    }
</style>
