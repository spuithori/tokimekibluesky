<script lang="ts">
    import type { ClientRectObject, VirtualElement } from 'svelte-floating-ui/core'
    import { offset, flip } from "svelte-floating-ui/dom";
    import { createFloatingActions } from 'svelte-floating-ui'
    import { recordUse } from '$lib/emoji/usage';

    let { props } = $props();
    let selectedIndex = $derived.by(() => {
        void props;
        return 0;
    });
    const _props = $state(props);

    const [floatingRef, floatingContent] = createFloatingActions({
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [
            offset(8),
            flip(),
        ]
    });

    const virtualElement: VirtualElement = {getBoundingClientRect(): ClientRectObject {
            return {
                x: 0,
                y: 0,
                top: _props.clientRect()?.top,
                left: _props.clientRect()?.left,
                bottom: 0,
                right: 0,
                width: _props.clientRect()?.width,
                height: _props.clientRect()?.height,
            }
        }}
    floatingRef(virtualElement);

    function selectItem(index) {
        const item = props?.items?.[index];

        if (item) {
            recordUse(item.char);
            props.command({emoji: item.emoji});
        }
    }

    export function handleKeyDown({ event }) {
        const count = props?.items?.length ?? 0;

        if (!count) {
            return false;
        }

        if (event.key === 'ArrowUp') {
            selectedIndex = (selectedIndex + count - 1) % count;
            return true;
        }

        if (event.key === 'ArrowDown') {
            selectedIndex = (selectedIndex + 1) % count;
            return true;
        }

        if (event.key === 'Enter' && !event.ctrlKey) {
            selectItem(selectedIndex);
            return true;
        }

        return false;
    }
</script>

{#if props?.items?.length}
  <div class="emoji-list" use:floatingContent>
    {#each props.items as item, index (item.char)}
      <button class="emoji-list__item" class:emoji-list__item--selected={index === selectedIndex} onclick={() => {selectItem(index)}}>
        <span class="emoji-list__emoji">{item.emoji}</span>
        <span class="emoji-list__name">{item.name}</span>
      </button>
    {/each}
  </div>
{/if}

<style lang="postcss">
    .emoji-list {
        display: flex;
        flex-direction: column;
        background: var(--surface-raised, var(--bg-color-1));
        padding: 4px 8px;
        z-index: 100;
        border-radius: var(--radius-overlay, var(--border-radius-3));
        box-shadow: var(--elevation-2, 0 0 10px var(--box-shadow-color-2));

        &__item {
            color: var(--text-color-1);
            letter-spacing: .025em;
            white-space: nowrap;
            padding: 8px;
            width: 100%;
            text-align: left;
            border-radius: var(--radius-control, var(--border-radius-2));
            display: flex;
            gap: 4px;
            align-items: center;

            &--selected {
                background-color: var(--state-selected, var(--bg-color-2));
            }

            &:hover {
                background-color: var(--state-hover, var(--bg-color-2));
            }
        }

        &__emoji {
            font-size: 14px;
        }

        &__name {
            font-weight: bold;
            font-size: 12px;
        }
    }
</style>