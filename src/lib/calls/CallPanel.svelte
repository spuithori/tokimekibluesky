<script lang="ts">
    import { untrack, type Snippet } from 'svelte';
    import { _ } from 'tokimeki-i18n';
    import { LIMITS, countGraphemes, truncateGraphemes, type PresenceEntry } from '@bluelines-stream/sdk';
    import Check from '@lucide/svelte/icons/check';
    import Ellipsis from '@lucide/svelte/icons/ellipsis';
    import Phone from '@lucide/svelte/icons/phone';
    import PhoneOff from '@lucide/svelte/icons/phone-off';
    import type { Agent } from '$lib/agent';
    import Menu from '$lib/components/ui/Menu.svelte';
    import { settingsStore } from '$lib/settings/settings.svelte';
    import CallAvatar from './CallAvatar.svelte';
    import { ALLOW_CHOICES } from './constants';
    import { calls, type CallMode } from './runtime.svelte';

    interface Props {
        _agent: Agent;
        account?: Snippet;
        ondisable: () => void;
    }

    let { _agent, account, ondisable }: Props = $props();

    const MODES: CallMode[] = ['callme', 'available', 'busy', 'offline'];
    const INCOMING = ['center', 'compact'] as const;
    const PICK_MAX = LIMITS.roomMaxMembers - 1;

    untrack(() => calls.open(_agent));

    const session = $derived(calls.sessions.get(_agent.did()) ?? null);
    const mode = $derived(session?.mode ?? null);

    let draft = $state<string | null>(null);
    let picking = $state(false);
    let picked = $state<string[]>([]);
    let isMenuOpen = $state(false);

    const note = $derived(draft ?? session?.note ?? '');
    const canCall = $derived(session?.connection === 'connected' && !calls.busy);

    const groups = $derived.by(() => {
        const list = session?.listed ?? [];
        const sections: Array<{ id: CallMode; people: PresenceEntry[] }> = [
            { id: 'callme', people: list.filter((entry) => entry.state === 'callme') },
            { id: 'available', people: list.filter((entry) => entry.state !== 'callme' && entry.state !== 'offline') },
            { id: 'offline', people: list.filter((entry) => entry.state === 'offline') },
        ];
        return sections.filter((section) => section.people.length);
    });

    const pickable = $derived((session?.listed ?? []).filter((entry) => entry.state !== 'offline').length > 1);

    function commitNote() {
        if (draft === null || !session) return;
        const value = draft.trim();
        draft = null;
        if (value !== session.note && mode && mode !== 'offline') session.setMode(mode, value);
    }

    function togglePick(did: string) {
        if (picked.includes(did)) {
            picked = picked.filter((item) => item !== did);
        } else if (picked.length < PICK_MAX) {
            picked = [...picked, did];
        }
    }

    function endPick() {
        picking = false;
        picked = [];
    }

    function callPicked() {
        const dids = picked;
        endPick();
        calls.call(_agent, dids);
    }

    async function disable() {
        isMenuOpen = false;
        ondisable();
        await calls.disable(_agent.did());
    }
</script>

{#if session}
    <div class="call-panel" {@attach () => session.list()}>
        <div class="call-self">
            <div class="call-modes" role="radiogroup">
                {#each MODES as item (item)}
                    <button
                        class="call-modes__item"
                        class:call-modes__item--on={mode === item}
                        role="radio"
                        aria-checked={mode === item}
                        disabled={!mode}
                        onclick={() => session.setMode(item)}
                    >
                        <span class="call-modes__dot call-modes__dot--{item}"></span>
                        {$_(`call_mode_${item}`)}
                    </button>
                {/each}
            </div>

            <div class="call-note">
                {@render account?.()}

                <label class="call-note__field">
                    <input
                        class="call-note__input"
                        type="text"
                        placeholder={$_('call_note_placeholder')}
                        value={note}
                        disabled={!mode || mode === 'offline'}
                        oninput={(e) => (draft = truncateGraphemes(e.currentTarget.value, LIMITS.noteMaxGraphemes))}
                        onchange={commitNote}
                    />
                    <span class="call-note__count">{countGraphemes(note)}/{LIMITS.noteMaxGraphemes}</span>
                </label>

                <Menu bind:isMenuOpen buttonClassName="call-panel-menu" label={$_('call_menu')}>
                    {#snippet ref()}
                        <Ellipsis size={18} color="var(--text-color-3)"></Ellipsis>
                    {/snippet}

                    {#snippet content()}
                        <ul class="timeline-menu-list">
                            <li class="timeline-menu-list__item call-menu-heading">{$_('call_allow_title')}</li>

                            {#each ALLOW_CHOICES as choice (choice)}
                                <li class="timeline-menu-list__item">
                                    <button
                                        class="timeline-menu-list__button"
                                        onclick={() => {
                                            isMenuOpen = false;
                                            session.setAllowIncoming(choice);
                                        }}
                                    >
                                        <span class="menu-check">
                                            {#if session.self?.allowIncoming === choice}
                                                <Check size={18} color="var(--primary-color)"></Check>
                                            {/if}
                                        </span>
                                        {$_(`call_allow_${choice}`)}
                                    </button>
                                </li>
                            {/each}

                            <li class="timeline-menu-list__item call-menu-heading">{$_('call_list_title')}</li>

                            {#each ALLOW_CHOICES as choice (choice)}
                                <li class="timeline-menu-list__item">
                                    <button
                                        class="timeline-menu-list__button"
                                        onclick={() => {
                                            isMenuOpen = false;
                                            settingsStore.calls.list = choice;
                                        }}
                                    >
                                        <span class="menu-check">
                                            {#if settingsStore.calls.list === choice}
                                                <Check size={18} color="var(--primary-color)"></Check>
                                            {/if}
                                        </span>
                                        {$_(`call_allow_${choice}`)}
                                    </button>
                                </li>
                            {/each}

                            <li class="timeline-menu-list__item call-menu-heading">{$_('call_incoming_title')}</li>

                            {#each INCOMING as choice (choice)}
                                <li class="timeline-menu-list__item">
                                    <button
                                        class="timeline-menu-list__button"
                                        onclick={() => {
                                            isMenuOpen = false;
                                            settingsStore.calls.incoming = choice;
                                        }}
                                    >
                                        <span class="menu-check">
                                            {#if (settingsStore.calls.incoming === 'compact' ? 'compact' : 'center') === choice}
                                                <Check size={18} color="var(--primary-color)"></Check>
                                            {/if}
                                        </span>
                                        {$_(`call_incoming_${choice}`)}
                                    </button>
                                </li>
                            {/each}

                            <li class="timeline-menu-list__item">
                                <button class="timeline-menu-list__button" onclick={disable}>
                                    <PhoneOff size={18} color="var(--danger-color)"></PhoneOff>
                                    <span class="text-danger">{$_('call_disable')}</span>
                                </button>
                            </li>
                        </ul>
                    {/snippet}
                </Menu>
            </div>

            {#if session.opening || session.connection === 'reconnecting'}
                <p class="call-self__connection">{$_(session.connection === 'reconnecting' ? 'call_reconnecting' : 'call_connecting')}</p>
            {/if}
        </div>

        {#if groups.length}
            {#each groups as group, index (group.id)}
                <div class="call-section">
                    <span>{$_(`call_mode_${group.id}`)}</span>
                    <span>{group.people.length}</span>

                    {#if index === 0 && (pickable || picking)}
                        <button class="call-section__action" onclick={() => (picking ? endPick() : (picking = true))}>
                            {$_(picking ? 'call_pick_cancel' : 'call_pick')}
                        </button>
                    {/if}
                </div>

                <ul class="call-people">
                    {#each group.people as entry (entry.did)}
                        {@const offline = entry.state === 'offline'}
                        {@const profile = calls.profiles.get(entry.did)}
                        <li class="call-row" class:call-row--offline={offline}>
                            <a class="call-row__who" href="/profile/{profile?.handle ?? entry.did}">
                                <CallAvatar src={profile?.avatar} size={40} mark={entry.state}></CallAvatar>

                                <span class="call-row__body">
                                    <span class="call-row__name">{calls.nameOf(entry.did)}</span>
                                    <span class="call-row__sub">
                                        {entry.note || (entry.state === 'busy' ? $_('call_mode_busy') : profile ? `@${profile.handle}` : '')}
                                    </span>
                                </span>
                            </a>

                            {#if !offline}
                                {#if picking}
                                    {@const on = picked.includes(entry.did)}
                                    <button
                                        class="call-check"
                                        class:call-check--on={on}
                                        role="checkbox"
                                        aria-checked={on}
                                        aria-label={calls.nameOf(entry.did) || entry.did}
                                        disabled={!on && picked.length >= PICK_MAX}
                                        onclick={() => togglePick(entry.did)}
                                    >
                                        {#if on}
                                            <Check size={16} color="var(--on-accent, var(--bg-color-1))" strokeWidth={3}></Check>
                                        {/if}
                                    </button>
                                {:else}
                                    <button
                                        class="call-button"
                                        class:call-button--callme={entry.state === 'callme'}
                                        aria-label={$_('call_start')}
                                        disabled={!canCall}
                                        onclick={() => calls.call(_agent, [entry.did])}
                                    >
                                        <Phone size={18} color={entry.state === 'callme' ? 'var(--on-accent, var(--bg-color-1))' : 'var(--text-color-1)'}></Phone>
                                    </button>
                                {/if}
                            {/if}
                        </li>
                    {/each}
                </ul>
            {/each}

            {#if picking}
                <div class="call-pickbar">
                    <p class="call-pickbar__text">
                        {#if picked.length}
                            <b>{picked.map((did) => calls.nameOf(did)).filter(Boolean).join('、')}</b>
                        {/if}

                        {#if picked.length < PICK_MAX}
                            <span>{$_('call_pick_left', { count: PICK_MAX - picked.length })}</span>
                        {/if}
                    </p>

                    <button class="call-pickbar__call" disabled={!picked.length || !canCall} onclick={callPicked}>
                        <Phone size={16} color="var(--on-accent, var(--bg-color-1))"></Phone>
                        {$_('call_pick_call', { count: picked.length })}
                    </button>
                </div>
            {/if}
        {:else if session.connection === 'connected' && !session.sorting}
            <p class="call-panel__empty">{$_('call_list_empty')}</p>
        {/if}
    </div>
{/if}

<style lang="postcss">
    .call-panel {
        color: var(--text-color-1);
        font-size: 14px;

        &__empty {
            padding: 24px 16px;
            color: var(--text-color-3);
            text-align: center;
        }
    }

    .call-self {
        container: call-self / inline-size;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 14px 16px 16px;
        border-bottom: 1px solid var(--border-color-2);

        &__connection {
            font-size: 12.5px;
            line-height: 1.5;
            color: var(--text-color-3);
        }
    }

    .call-modes {
        display: grid;
        grid-template-columns: repeat(4, auto);
        gap: 2px;
        padding: 3px;
        border-radius: 10px;
        background-color: var(--bg-color-2);

        @container call-self (max-width: 345px) {
            grid-template-columns: repeat(2, 1fr);
        }

        &__item {
            min-height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            padding: 4px 6px;
            border-radius: 8px;
            font-size: 12px;
            font-weight: 600;
            line-height: 1.3;
            color: var(--text-color-3);

            &--on {
                background-color: var(--bg-color-1);
                color: var(--text-color-1);
                box-shadow: 0 1px 2px rgba(0, 0, 0, .12);
            }
        }

        &__dot {
            width: 8px;
            height: 8px;
            flex: none;
            border-radius: 50%;
            background-color: var(--primary-color);

            &--available {
                background-color: transparent;
                box-shadow: inset 0 0 0 2px var(--primary-color);
            }

            &--busy {
                background-color: var(--text-color-3);
            }

            &--offline {
                background-color: transparent;
                box-shadow: inset 0 0 0 2px var(--text-color-3);
            }
        }
    }

    .call-note {
        display: flex;
        align-items: center;
        gap: 8px;

        &__field {
            flex: 1;
            min-width: 0;
            height: 36px;
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 0 10px;
            border-radius: var(--radius-control, 8px);
            box-shadow: inset 0 0 0 1px var(--border-color-1);

            &:focus-within {
                box-shadow: inset 0 0 0 2px var(--primary-color);
            }
        }

        &__input {
            flex: 1;
            min-width: 0;
            height: 100%;
            font-size: 14px;
            color: var(--text-color-1);
            background: transparent;
            outline: none;

            &::placeholder {
                color: var(--text-color-3);
            }
        }

        &__count {
            flex: none;
            font-size: 11.5px;
            font-variant-numeric: tabular-nums;
            color: var(--text-color-3);
        }

        & :global(.call-panel-menu) {
            width: 36px;
            height: 36px;
            flex: none;
            display: grid;
            place-content: center;
            border-radius: var(--radius-round, 50%);

            &:hover {
                background-color: var(--state-hover, var(--bg-color-2));
            }
        }
    }

    :global(.call-menu-heading) {
        padding: 8px 12px 4px;
        font-size: 12.5px;
        font-weight: bold;
        color: var(--text-color-3);
    }

    .call-section {
        display: flex;
        align-items: baseline;
        gap: 6px;
        padding: 14px 16px 4px;
        font-size: 12.5px;
        font-weight: bold;
        color: var(--text-color-3);

        &__action {
            margin-left: auto;
            font-size: 12.5px;
            font-weight: bold;
            color: var(--primary-color);
        }
    }

    .call-people {
        padding: 0 16px;
        list-style: none;
    }

    .call-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 0;
        min-width: 0;

        & + & {
            border-top: 1px solid var(--border-color-2);
        }

        &__who {
            flex: 1;
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 12px;
            color: inherit;
        }

        &__body {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
        }

        &__name {
            font-size: 14px;
            font-weight: bold;
            line-height: 1.35;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        &__sub {
            font-size: 12.5px;
            line-height: 1.5;
            color: var(--text-color-3);
            overflow-wrap: anywhere;
        }

        &--offline {
            :global(.call-avatar) {
                opacity: .5;
            }

            .call-row__name {
                font-weight: 600;
                color: var(--text-color-3);
            }
        }
    }

    .call-button {
        width: 36px;
        height: 36px;
        flex: none;
        display: grid;
        place-content: center;
        border-radius: var(--radius-round, 50%);
        background-color: var(--bg-color-2);

        &--callme {
            background-color: var(--primary-color);
        }

        &:disabled {
            opacity: .4;
        }
    }

    .call-check {
        width: 24px;
        height: 24px;
        margin: 6px;
        flex: none;
        display: grid;
        place-content: center;
        border-radius: 50%;
        box-shadow: inset 0 0 0 2px var(--border-color-1);

        &--on {
            background-color: var(--primary-color);
            box-shadow: none;
        }

        &:disabled {
            opacity: .4;
        }
    }

    .call-pickbar {
        position: sticky;
        bottom: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 16px;
        border-top: 1px solid var(--border-color-2);
        background-color: var(--bg-color-1);

        &__text {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            font-size: 12.5px;
            line-height: 1.5;
            color: var(--text-color-3);

            b {
                font-size: 14px;
                color: var(--text-color-1);
                overflow-wrap: anywhere;
            }
        }

        &__call {
            flex: none;
            height: 40px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0 14px;
            border-radius: var(--radius-control, 8px);
            font-size: 14px;
            font-weight: bold;
            white-space: nowrap;
            color: var(--on-accent, var(--bg-color-1));
            background-color: var(--primary-color);

            &:disabled {
                opacity: .4;
            }
        }
    }
</style>
