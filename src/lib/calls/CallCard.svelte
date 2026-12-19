<script lang="ts">
    import type { Snippet } from 'svelte';
    import type { HTMLAttributes } from 'svelte/elements';

    interface Props extends HTMLAttributes<HTMLDivElement> {
        center?: boolean;
        children: Snippet;
    }

    let { center = false, children, ...rest }: Props = $props();
</script>

<div class={['call-card', { 'call-card--center': center }]} {...rest}>
    {@render children()}
</div>

<style lang="postcss">
    .call-card {
        order: 1;
        width: 320px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px;
        border-radius: var(--radius-overlay, 16px);
        background-color: var(--bg-color-1);
        box-shadow: 0 0 0 1px var(--border-color-1), 0 12px 32px rgba(0, 0, 0, .18);
        line-height: 1.5;

        @media (max-width: 767px) {
            width: auto;
            gap: 14px;
            padding: 16px;
        }

        &--center {
            width: 360px;
            max-width: 100%;
            gap: 28px;
            padding: 36px 24px 24px;
            border-radius: var(--radius-overlay, 24px);
            box-shadow: 0 0 0 1px var(--border-color-1), 0 24px 64px rgba(0, 0, 0, .28);
        }
    }

    :global(.call-card__who) {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }

    :global(.call-card__name) {
        font-size: 14px;
        font-weight: bold;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    :global(.call-card__sub) {
        font-size: 12.5px;
        color: var(--text-color-3);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
</style>
