<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { _, locale } from 'tokimeki-i18n';
    import Car from '@lucide/svelte/icons/car';
    import Clock from '@lucide/svelte/icons/clock';
    import Flag from '@lucide/svelte/icons/flag';
    import Hand from '@lucide/svelte/icons/hand';
    import Hash from '@lucide/svelte/icons/hash';
    import Lightbulb from '@lucide/svelte/icons/lightbulb';
    import PawPrint from '@lucide/svelte/icons/paw-print';
    import Search from '@lucide/svelte/icons/search';
    import Smile from '@lucide/svelte/icons/smile';
    import Trophy from '@lucide/svelte/icons/trophy';
    import Utensils from '@lucide/svelte/icons/utensils';
    import { clickOutside } from '$lib/clickOutSide';
    import { loadEmojis, withTone } from './data';
    import { layoutShelves, moveIndex, shelfAt, visibleRows } from './layout';
    import { searchEmojis } from './search';
    import { EMOJI_FONT } from './support';
    import { frequentChars, migrateLegacyUsage, readTone, recordUse, writeTone } from './usage';
    import type { EmojiItem, EmojiSection, EmojiSet } from './types';

    interface Props {
        onpick: (emoji: EmojiItem) => void;
        onclose: () => void;
        ignore?: HTMLElement;
        extra?: EmojiSection[];
    }

    let { onpick, onclose, ignore, extra = [] }: Props = $props();

    const id = $props.id();
    const ICONS = [Smile, Hand, PawPrint, Utensils, Car, Trophy, Lightbulb, Hash, Flag];
    const FREQUENT_LIMIT = 16;
    const SCROLL_STEP = 20;
    const HAND = '✋';

    let set = $state.raw<EmojiSet>();
    let frequent = $state.raw<EmojiItem[]>([]);
    let isFailed = $state(false);
    let query = $state('');
    let tone = $state(readTone());
    let isToneOpen = $state(false);
    let active = $state(-1);
    let scroller = $state<HTMLElement>();
    let width = $state(0);
    let height = $state(0);
    let top = $state(0);

    const isSearching = $derived(query.trim() !== '');
    const sections: EmojiSection[] = $derived([
        ...(frequent.length ? [{ id: 'frequent', label: $_('emoji_frequent'), icon: Clock, items: frequent }] : []),
        ...extra,
        ...(set?.groups.map((group, i) => ({ id: `group-${i}`, label: group.label, icon: ICONS[i], items: group.items })) ?? []),
    ]);
    const results = $derived(isSearching && set
        ? searchEmojis([...extra.flatMap((section) => section.items), ...set.items], query, Infinity, frequentChars())
        : []);
    const shown = $derived(isSearching ? [{ id: 'results', label: '', items: results, cell: undefined }] : sections);
    const shelves = $derived(width ? layoutShelves(shown, width) : []);
    const total = $derived(shelves.reduce((sum, shelf) => sum + shelf.height, 0));
    const current = $derived(shelves.findLastIndex((shelf) => shelf.start < top + SCROLL_STEP));
    const activeShelf = $derived(active < 0 ? undefined : shelfAt(shelves, active));
    const activeItem = $derived(activeShelf?.items[active - activeShelf.offset]);

    onMount(async () => {
        try {
            const loaded = await loadEmojis($locale);
            migrateLegacyUsage(loaded);
            tone = readTone();
            frequent = frequentChars().slice(0, FREQUENT_LIMIT).flatMap((char) => loaded.byChar.get(char) ?? []);
            set = loaded;
        } catch (e) {
            console.error(e);
            isFailed = true;
        }
    });

    function focusSearch(node: HTMLInputElement) {
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
            node.focus({ preventScroll: true });
        }
    }

    function scrollTo(position: number) {
        scroller?.scrollTo({ top: position });
    }

    function handleSearch() {
        active = isSearching ? 0 : -1;
        scrollTo(0);
    }

    function handleScroll() {
        top = Math.floor((scroller?.scrollTop ?? 0) / SCROLL_STEP) * SCROLL_STEP;
    }

    function pick(item: EmojiItem) {
        if (!item.src) recordUse(item.char);
        onpick(item.src ? item : { ...item, char: withTone(item, tone) });
    }

    function itemIndex(target: EventTarget | null): number {
        const cell = (target as HTMLElement).closest<HTMLElement>('[data-index]');
        return cell ? Number(cell.dataset.index) : -1;
    }

    function handleClick(event: MouseEvent) {
        const index = itemIndex(event.target);
        const shelf = index < 0 ? undefined : shelfAt(shelves, index);
        if (shelf) pick(shelf.items[index - shelf.offset]);
    }

    function handlePointerOver(event: PointerEvent) {
        if (event.pointerType !== 'mouse') return;
        const index = itemIndex(event.target);
        if (index >= 0) active = index;
    }

    async function reveal() {
        if (!activeShelf || !scroller) return;
        const row = Math.floor((active - activeShelf.offset) / activeShelf.columns);
        const start = activeShelf.start + activeShelf.header + row * activeShelf.pitch;
        const above = start - activeShelf.header;
        const below = start + activeShelf.pitch - height;
        await tick();
        if (scroller.scrollTop > above) scrollTo(above);
        else if (scroller.scrollTop < below) scrollTo(below);
    }

    function handleKeyDown(event: KeyboardEvent) {
        if (event.isComposing) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (isToneOpen) isToneOpen = false;
            else onclose();
            return;
        }
        if (event.target !== event.currentTarget) return;

        if (event.key === 'Enter' && activeItem) {
            event.preventDefault();
            pick(activeItem);
            return;
        }
        const isVertical = event.key === 'ArrowDown' || event.key === 'ArrowUp';
        const isHorizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
        if (isVertical || (isHorizontal && active >= 0 && !(isSearching && active === 0 && event.key === 'ArrowLeft'))) {
            if (event.key === 'ArrowUp' && active < 0) return;
            event.preventDefault();
            active = moveIndex(shelves, active, event.key);
            void reveal();
        }
    }

    function handleEscape(event: KeyboardEvent) {
        if (event.key === 'Escape') handleKeyDown(event);
    }

    function selectTone(value: number) {
        tone = value;
        writeTone(value);
        isToneOpen = false;
    }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
    class="emoji-picker"
    style:--emoji-font={EMOJI_FONT}
    use:clickOutside={{ ignoreElement: ignore }}
    onoutclick={onclose}
    onkeydown={handleEscape}
>
    <div class="emoji-picker__nav">
        {#each sections as section, i (section.id)}
            {@const Icon = section.icon}
            <button
                type="button"
                class="emoji-picker__tab"
                class:emoji-picker__tab--active={!isSearching && i === current}
                aria-label={section.label}
                title={section.label}
                onmousedown={(event) => event.preventDefault()}
                onclick={async () => {
                    query = '';
                    active = -1;
                    await tick();
                    scrollTo(shelves[i].start);
                }}
            >
                <Icon size={18} />
            </button>
        {/each}
    </div>

    <div class="emoji-picker__tools">
        <label class="emoji-picker__search">
            <Search size={16} />
            <input
                type="text"
                role="combobox"
                aria-label={$_('search')}
                aria-expanded="true"
                aria-controls="{id}-list"
                aria-activedescendant={activeItem ? `${id}-${active}` : undefined}
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                placeholder={$_('search')}
                bind:value={query}
                oninput={handleSearch}
                onkeydown={handleKeyDown}
                {@attach focusSearch}
            />
        </label>
    </div>

    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
        class="emoji-picker__body"
        id="{id}-list"
        role="listbox"
        tabindex="-1"
        aria-label={$_('emoji_picker')}
        bind:this={scroller}
        bind:clientHeight={height}
        onscroll={handleScroll}
        onclick={handleClick}
        onpointerover={handlePointerOver}
        onmousedown={(event) => { if (itemIndex(event.target) >= 0) event.preventDefault(); }}
    >
        <div class="emoji-picker__canvas" style:height="{total}px" bind:clientWidth={width}>
            {#each shelves as shelf, i (shown[i].id)}
                <div class="emoji-picker__section" style:top="{shelf.start}px" style:height="{shelf.height}px">
                    {#if shelf.header}
                        <div class="emoji-picker__heading" style:height="{shelf.header}px">{shown[i].label}</div>
                    {/if}
                    {#each visibleRows(shelf, top, height + SCROLL_STEP) as row (row)}
                        <div
                            class="emoji-picker__row"
                            style:top="{shelf.header + row * shelf.pitch}px"
                            style:height="{shelf.pitch}px"
                            style:--columns={shelf.columns}
                        >
                            {#each shelf.items.slice(row * shelf.columns, (row + 1) * shelf.columns) as item, column (item.id)}
                                {@const index = shelf.offset + row * shelf.columns + column}
                                <button
                                    type="button"
                                    role="option"
                                    tabindex="-1"
                                    id="{id}-{index}"
                                    class="emoji-picker__cell"
                                    class:emoji-picker__cell--active={index === active}
                                    data-index={index}
                                    aria-label={item.label}
                                    aria-selected={index === active}
                                >
                                    {#if item.src}
                                        <img src={item.src} alt="" loading="lazy" decoding="async" />
                                    {:else}
                                        {withTone(item, tone)}
                                    {/if}
                                </button>
                            {/each}
                        </div>
                    {/each}
                </div>
            {/each}
        </div>

        {#if isFailed || (isSearching && set && !results.length)}
            <p class="emoji-picker__none">{$_(isFailed ? 'emoji_load_failed' : 'search_no_results')}</p>
        {/if}
    </div>

    <div class="emoji-picker__foot">
        {#if activeItem}
            <span class="emoji-picker__sample">
                {#if activeItem.src}
                    <img src={activeItem.src} alt="" />
                {:else}
                    {withTone(activeItem, tone)}
                {/if}
            </span>
            <span class="emoji-picker__name">{activeItem.label}</span>
            <span class="emoji-picker__code">:{activeItem.code}:</span>
        {/if}

        <button
            type="button"
            class="emoji-picker__tone emoji-picker__tone--current"
            aria-label={$_('emoji_skin_tone')}
            aria-expanded={isToneOpen}
            title={$_('emoji_skin_tone')}
            onclick={() => { isToneOpen = !isToneOpen; }}
        >{tone ? HAND + String.fromCodePoint(0x1f3fa + tone) : HAND}</button>

        {#if isToneOpen}
            <div class="emoji-picker__tones" role="group" aria-label={$_('emoji_skin_tone')}>
                {#each [0, 1, 2, 3, 4, 5] as value (value)}
                    <button
                        type="button"
                        class="emoji-picker__tone"
                        aria-label={value ? set?.tones[value - 1] : $_('emoji_skin_tone_default')}
                        aria-pressed={tone === value}
                        onclick={() => selectTone(value)}
                    >{value ? HAND + String.fromCodePoint(0x1f3fa + value) : HAND}</button>
                {/each}
            </div>
        {/if}
    </div>
</div>

<style lang="postcss">
    .emoji-picker {
        display: flex;
        flex-direction: column;
        width: var(--emoji-picker-width, 352px);
        max-width: var(--emoji-picker-max-width, calc(100vw - 16px));
        height: var(--emoji-picker-height, min(420px, 60dvh));
        overflow: hidden;
        border: 1px solid var(--border-color-2);
        border-radius: var(--radius-overlay, var(--border-radius-4));
        background: var(--side-popup-bg, var(--overlay-base-bg-1, var(--bg-color-1)));
        box-shadow: var(--elevation-2, 0 0 10px var(--box-shadow-color-2));
        color: var(--text-color-1);

        &__nav {
            flex: none;
            display: flex;
            padding: 4px 8px 0;
            border-bottom: 1px solid var(--border-color-2);
        }

        &__tab {
            flex: 1;
            min-width: 0;
            height: 36px;
            display: grid;
            place-content: center;
            color: var(--text-color-3);
            border-bottom: 2px solid transparent;

            &:hover {
                color: var(--text-color-1);
            }

            &--active {
                color: var(--primary-color);
                border-bottom-color: var(--primary-color);
            }
        }

        &__tools {
            flex: none;
            padding: 8px;
        }

        &__search {
            display: flex;
            align-items: center;
            gap: 8px;
            height: 36px;
            padding: 0 12px;
            border: 1px solid transparent;
            border-radius: var(--radius-control, var(--border-radius-3));
            background: var(--bg-color-2);
            color: var(--text-color-3);

            &:focus-within {
                border-color: var(--primary-color);
            }

            input {
                flex: 1;
                min-width: 0;
                height: 100%;
                padding: 0;
                border: none;
                outline: none;
                background: transparent;
                color: var(--text-color-1);
                font-size: 14px;

                &::placeholder {
                    color: var(--text-color-3);
                }

                @media (max-width: 767px) {
                    font-size: 16px;
                }
            }
        }

        &__tone {
            flex: none;
            width: 36px;
            height: 36px;
            border-radius: var(--radius-control, var(--border-radius-2));
            font-family: var(--emoji-font);
            font-size: 20px;
            line-height: 1;

            &:hover {
                background: var(--state-hover, var(--bg-color-2));
            }

            &--current {
                margin-left: auto;
            }

            &[aria-pressed='true'] {
                background: var(--state-selected, var(--bg-color-2));
            }
        }

        &__tones {
            position: absolute;
            z-index: 3;
            top: 4px;
            right: 44px;
            display: flex;
            border-radius: var(--radius-control, var(--border-radius-3));
            background: var(--side-popup-bg, var(--overlay-base-bg-1, var(--bg-color-1)));
            box-shadow: var(--elevation-2, 0 0 10px var(--box-shadow-color-2));
        }

        &__body {
            flex: 1;
            min-height: 0;
            padding: 0 8px;
            overflow-y: auto;
            overscroll-behavior: contain;
            scrollbar-width: thin;
            outline: none;
        }

        &__canvas {
            position: relative;
        }

        &__section {
            position: absolute;
            left: 0;
            right: 0;
        }

        &__heading {
            position: sticky;
            z-index: 2;
            top: 0;
            display: flex;
            align-items: center;
            padding: 0 4px;
            background: var(--side-popup-bg, var(--overlay-base-bg-1, var(--bg-color-1)));
            color: var(--text-color-3);
            font-size: 12px;
            font-weight: bold;
        }

        &__row {
            position: absolute;
            left: 0;
            right: 0;
            display: grid;
            grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
            contain: strict;
        }

        &__cell {
            min-width: 0;
            display: grid;
            place-content: center;
            border-radius: var(--radius-control, var(--border-radius-2));
            font-family: var(--emoji-font);
            font-size: 24px;
            line-height: 1;

            &--active {
                background: var(--state-selected, var(--bg-color-2));
            }

            img {
                width: 100%;
                height: 100%;
                padding: 4px;
                object-fit: contain;
            }
        }

        &__none {
            padding: 24px 8px;
            color: var(--text-color-3);
            font-size: 14px;
            text-align: center;
        }

        &__foot {
            flex: none;
            position: relative;
            display: flex;
            align-items: center;
            gap: 8px;
            height: 44px;
            padding: 0 4px 0 12px;
            border-top: 1px solid var(--border-color-2);
            font-size: 13px;
        }

        &__sample {
            flex: none;
            font-family: var(--emoji-font);
            font-size: 24px;
            line-height: 1;

            img {
                width: 28px;
                height: 28px;
                object-fit: contain;
            }
        }

        &__name,
        &__code {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        &__name {
            font-weight: bold;
        }

        &__code {
            flex-shrink: 2;
            color: var(--text-color-3);
        }
    }
</style>
