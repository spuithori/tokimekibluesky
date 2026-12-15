<script lang="ts">
    import { _ } from 'tokimeki-i18n';
    import type { Attachment } from 'svelte/attachments';
    import { on } from 'svelte/events';
    import Mic from '@lucide/svelte/icons/mic';
    import MicOff from '@lucide/svelte/icons/mic-off';
    import Phone from '@lucide/svelte/icons/phone';
    import PhoneOff from '@lucide/svelte/icons/phone-off';
    import UserPlus from '@lucide/svelte/icons/user-plus';
    import type { PresenceEntry } from '@bluelines-stream/sdk';
    import { agentsByDid } from '$lib/stores';
    import { publishState } from '$lib/classes/publishState.svelte';
    import { settingsStore } from '$lib/settings/settings.svelte';
    import CallAvatar from './CallAvatar.svelte';
    import { ring, ringback } from './ring';
    import { calls, type CallPerson, type LiveCall } from './runtime.svelte';

    $effect(() => {
        calls.sync(settingsStore.calls.accounts, $agentsByDid);
    });

    const lives = $derived(calls.lives);
    const ringing = $derived(lives.filter((live) => live.ringingIn));
    const current = $derived(lives.find((live) => !live.ringingIn && live.state !== 'ended') ?? null);
    const several = $derived(calls.sessions.size > 1);
    const centered = $derived(ringing.length > 0 && !current && settingsStore.calls.incoming !== 'compact');

    let expanded = $state(false);
    let adding = $state(false);

    const open = $derived(expanded && current !== null);
    const candidates = $derived.by(() => {
        if (!open || !adding || !current) return [];
        const inCall = new Set(current.people.map((person) => person.did));
        return current.session.listed.filter((entry) => online(entry) && !inCall.has(entry.did));
    });

    const faces = $derived(current ? current.people.filter((person) => person.state !== 'left').slice(0, 3) : []);

    const online = (entry: PresenceEntry) => entry.state !== 'offline';

    function handleOf(did: string) {
        const handle = calls.profiles.get(did)?.handle;
        return handle ? `@${handle}` : '';
    }

    function titleOf(live: LiveCall) {
        return live.people.length > 1 ? $_('call_group') : calls.nameOf(live.people[0]?.did ?? live.from);
    }

    function personLabel(person: CallPerson) {
        return person.state === 'left' ? $_(`call_left_${person.reason ?? 'ended'}`) : $_(`call_person_${person.state}`);
    }

    function clock(ms: number) {
        const total = Math.max(0, Math.floor(ms / 1000));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const pad = (value: number) => String(value).padStart(2, '0');
        return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    }

    function ticking(read: () => string): Attachment<HTMLElement> {
        return (node) => {
            const draw = () => {
                node.textContent = read();
            };
            draw();
            const timer = setInterval(draw, 1000);
            return () => clearInterval(timer);
        };
    }

    function sink(stream: MediaStream): Attachment<HTMLAudioElement> {
        return (node) => {
            node.srcObject = stream;
            node.play().catch(() => {});
            return () => {
                node.srcObject = null;
            };
        };
    }

    const ringtone: Attachment = () => ring();

    const ringbackTone: Attachment = () => ringback();

    const stage: Attachment<HTMLDialogElement> = (node) => {
        const before = document.activeElement;
        let live = true;
        const show = () => {
            if (!live || node.open) return;
            node.showModal();
            node.focus();
        };
        const offs = [on(node, 'cancel', (event) => event.preventDefault()), on(node, 'close', show)];
        show();
        return () => {
            live = false;
            for (const off of offs) off();
            node.close();
            if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
        };
    };

    function toggle() {
        expanded = !open;
        adding = false;
    }

    function add(live: LiveCall, did: string) {
        adding = false;
        calls.add(live, did);
    }
</script>

{#if current || ringing.length}
    <div
        class="call-dock"
        class:call-dock--v2={settingsStore.design.mobileNewUi}
        class:call-dock--compose={publishState.show && !settingsStore.design.mobilePostLayoutTop}
    >
        {#if current}
            {@const call = current}
            <div class="call-island">
                <button class="call-island__main" aria-expanded={open} aria-label={$_('call_details')} onclick={toggle}>
                    <span class="call-island__avatars" class:call-island__avatars--stack={faces.length > 1}>
                        {#each faces as person (person.did)}
                            <CallAvatar
                                did={person.did}
                                size={faces.length > 1 ? 32 : 36}
                                halo={call.speaking.includes(person.did) ? 'speaking' : person.state === 'calling' ? 'ringing' : null}
                            ></CallAvatar>
                        {/each}
                    </span>

                    <span class="call-island__body">
                        <span class="call-island__name">{titleOf(call)}</span>
                        <span class="call-island__sub">
                            {#if (call.state === 'connected' || call.state === 'reconnecting') && call.connectedAt}
                                {@const from = call.connectedAt}
                                <span {@attach ticking(() => clock(Date.now() - from))}></span>
                                {#if call.state === 'reconnecting'}
                                    <span class="call-island__reconnecting">{$_('call_reconnecting')}</span>
                                {/if}
                            {:else if call.state === 'ringing'}
                                <span {@attach ringbackTone}>{$_('call_ringing')}</span>
                            {:else}
                                {$_(`call_${call.state === 'reconnecting' ? 'reconnecting' : 'connecting'}`)}
                            {/if}
                        </span>
                    </span>
                </button>

                {#if call.state !== 'ringing'}
                    <button
                        class="call-island__button"
                        class:call-island__button--muted={call.muted}
                        aria-label={$_(call.muted ? 'call_unmute' : 'call_mute')}
                        aria-pressed={call.muted}
                        onclick={() => call.toggleMute()}
                    >
                        {#if call.muted}
                            <MicOff size={20} color="var(--danger-color)"></MicOff>
                        {:else}
                            <Mic size={20} color="var(--text-color-1)"></Mic>
                        {/if}
                    </button>
                {/if}

                <button class="call-island__button call-island__button--hangup" aria-label={$_('call_hangup')} onclick={() => call.raw.hangup()}>
                    <PhoneOff size={20} color="#fff"></PhoneOff>
                </button>
            </div>

            {#if open}
                <div class="call-card">
                    {#if adding}
                        <ul class="call-card__list" {@attach () => call.session.list(online)}>
                            {#each candidates as entry (entry.did)}
                                <li class="call-card__row">
                                    <CallAvatar did={entry.did} size={32} mark={entry.state}></CallAvatar>
                                    <span class="call-card__who">
                                        <span class="call-card__name">{calls.nameOf(entry.did)}</span>
                                        <span class="call-card__sub">{entry.note || handleOf(entry.did)}</span>
                                    </span>
                                    <button class="call-card__small" disabled={!call.canAdd} onclick={() => add(call, entry.did)}>
                                        <UserPlus size={15} color="var(--text-color-1)"></UserPlus>
                                        {$_('call_add')}
                                    </button>
                                </li>
                            {/each}
                        </ul>

                        <div class="call-card__foot">
                            <span></span>
                            <button class="call-card__small" onclick={() => (adding = false)}>{$_('call_add_back')}</button>
                        </div>
                    {:else}
                        <ul class="call-card__list">
                            {#each call.people as person (person.did)}
                                <li class="call-card__row">
                                    <CallAvatar did={person.did} size={32} halo={call.speaking.includes(person.did) ? 'speaking' : null}></CallAvatar>
                                    <span class="call-card__who">
                                        <span class="call-card__name">{calls.nameOf(person.did)}</span>
                                        <span class="call-card__sub">{personLabel(person)}</span>
                                    </span>

                                    {#if person.canReinvite}
                                        <button class="call-card__small" onclick={() => call.reinvite(person.did)}>{$_('call_reinvite')}</button>
                                    {/if}
                                </li>
                            {/each}
                        </ul>

                        {#if call.endsAt || call.canAdd}
                            <div class="call-card__foot">
                                <span>
                                    {#if call.endsAt}
                                        {@const until = call.endsAt}
                                        <span {@attach ticking(() => $_('call_relay_left', { time: clock(until - Date.now()) }))}></span>
                                    {/if}
                                </span>

                                {#if call.canAdd}
                                    <button class="call-card__small" onclick={() => (adding = true)}>
                                        <UserPlus size={15} color="var(--text-color-1)"></UserPlus>
                                        {$_('call_add')}
                                    </button>
                                {/if}
                            </div>
                        {/if}
                    {/if}
                </div>
            {/if}
        {/if}

        {#if centered}
            <dialog class="call-stage" tabindex="-1" closedby="none" {@attach stage}>
                {#each ringing as call (call.id)}
                    {@render incoming(call, true)}
                {/each}
            </dialog>
        {:else}
            {#each ringing as call (call.id)}
                {@render incoming(call, false)}
            {/each}
        {/if}
    </div>
{/if}

{#snippet incoming(call: LiveCall, center: boolean)}
    {@const group = call.raw.kind === 'group' && call.raw.members.length > 2}
    <div class="call-card" class:call-card--center={center} role="alert" {@attach ringtone}>
        <div class="call-card__caller">
            <CallAvatar did={call.from} size={center ? 96 : 44} halo="ringing"></CallAvatar>
            <span class="call-card__who">
                <span class="call-card__name call-card__name--lg">{calls.nameOf(call.from)}</span>
                <span class="call-card__sub">
                    <span>{handleOf(call.from)}</span>
                    <span class="call-card__kind">
                        {$_(group ? 'call_group' : current ? 'call_waiting' : 'call_voice')}
                        {#if group && call.raw.kind === 'group'}
                            {$_('call_group_count', { count: call.raw.members.length })}
                        {/if}
                    </span>
                </span>

                {#if several}
                    <span class="call-card__sub">{$_('call_to', { handle: `@${call.session.agent.handle()}` })}</span>
                {/if}
            </span>
        </div>

        <div class="call-card__actions">
            <button class="call-card__action call-card__action--decline" onclick={() => call.raw.decline()}>{$_('call_decline')}</button>
            <button class="call-card__action call-card__action--answer" onclick={() => calls.answer(call)}>
                {#if current}
                    {$_('call_switch')}
                {:else}
                    <Phone size={center ? 20 : 16} color="var(--on-accent, var(--bg-color-1))"></Phone>
                    {$_('call_answer')}
                {/if}
            </button>
        </div>
    </div>
{/snippet}

{#if current}
    {#each current.people as person (person.did)}
        {#if person.stream}
            <audio {@attach sink(person.stream)}></audio>
        {/if}
    {/each}
{/if}

<style lang="postcss">
    :global(:root) {
        --call-island-height: 52px;
        --call-island-height-v2: 48px;
        --call-lift: 8px;
        --call-lift-v2: 56px;
        --call-island-gap: 8px;
    }

    @media (max-width: 767px) {
        :global(:root:has(.call-island) .side-modal) {
            --side-modal-floor: calc(var(--call-lift) + var(--call-island-height) + var(--call-island-gap) + var(--safe-area-bottom, 0px));
        }

        :global(:root:has(.call-dock--v2 .call-island) .side-modal) {
            --side-modal-floor: calc(var(--call-lift-v2) + var(--call-island-height-v2) + var(--call-island-gap) + var(--safe-area-bottom, 0px));
        }
    }

    .call-dock {
        --call-toggle: 52px;
        --call-toggle-inset: 16px;
        --call-toggle-gap: 12px;
        --call-dock-inset: 12px;
        --call-island-inset: 4px;
        --call-compose-lift: 108px;
        position: fixed;
        z-index: 10040;
        right: calc(var(--call-toggle-inset) + var(--call-toggle) + var(--call-toggle-gap));
        bottom: calc(var(--call-toggle-inset) + var(--safe-area-bottom));
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 10px;
        pointer-events: none;
        color: var(--text-color-1);
        font-size: 14px;

        & > * {
            pointer-events: auto;
        }

        @media (max-width: 767px) {
            --call-toggle-gap: 10px;
            left: var(--call-dock-inset);
            right: var(--call-dock-inset);
            bottom: calc(var(--bar-bottom-height, 56px) + var(--call-lift) + var(--safe-area-bottom));
            align-items: stretch;

            :global(.left-mode) & {
                --call-toggle-inset: 20px;
            }

            &--v2 {
                --call-toggle: 48px;
                --call-island-height: var(--call-island-height-v2);
                --call-lift: var(--call-lift-v2);
                bottom: calc(var(--bar-bottom-height, 56px) + var(--call-lift) + var(--visual-viewport-height, 0px) + var(--safe-area-bottom));
            }

            &--compose {
                bottom: calc(100dvh - var(--visual-viewport-height, 100dvh) + var(--call-compose-lift) + var(--safe-area-bottom));
            }
        }
    }

    .call-stage {
        max-width: calc(100vw - 32px);
        margin: auto;
        padding: 0;
        border: 0;
        overflow: visible;
        background: transparent;
        outline: none;
        animation: call-stage-in .2s ease-out;

        &[open] {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        &::backdrop {
            background: var(--scrim, rgba(0, 0, 0, .6));
        }

        @media (prefers-reduced-motion: reduce) {
            animation: none;
        }
    }

    @keyframes call-stage-in {
        from {
            opacity: 0;
            transform: scale(.98);
        }
    }

    .call-island {
        order: 2;
        height: var(--call-island-height);
        max-width: 360px;
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 0 6px 0 8px;
        border-radius: var(--radius-overlay, 16px);
        background-color: var(--bg-color-1);
        box-shadow: 0 0 0 1px var(--border-color-1), 0 8px 24px rgba(0, 0, 0, .14);
        white-space: nowrap;

        @media (max-width: 767px) {
            --call-toggle-clear: calc(var(--call-toggle-inset) + var(--call-toggle) + var(--call-toggle-gap) - var(--call-dock-inset));
            max-width: none;
            margin: 0 var(--call-toggle-clear) 0 var(--call-island-inset);

            :global(.left-mode) & {
                margin: 0 var(--call-island-inset) 0 var(--call-toggle-clear);
            }

            .call-dock--compose &,
            :global(.left-mode) .call-dock--compose & {
                margin: 0 var(--call-island-inset);
            }
        }

        &__main {
            flex: 1;
            min-width: 0;
            height: 100%;
            display: flex;
            align-items: center;
            gap: 10px;
            padding-right: 6px;
            text-align: left;
            color: inherit;
        }

        &__avatars {
            flex: none;
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 0 2px;

            &--stack {
                gap: 0;

                & > :global(.call-avatar + .call-avatar) {
                    margin-left: -8px;
                    box-shadow: 0 0 0 2px var(--bg-color-1);
                }

                & > :global(.call-avatar--speaking) {
                    z-index: 1;
                    box-shadow: 0 0 0 2px var(--bg-color-1), 0 0 0 4px var(--primary-color);
                }
            }
        }

        &__body {
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            line-height: 1.3;
        }

        &__name {
            font-size: 14px;
            font-weight: bold;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        &__sub {
            font-size: 12px;
            font-variant-numeric: tabular-nums;
            color: var(--text-color-3);
        }

        &__reconnecting {
            margin-left: 6px;
        }

        &__button {
            width: 40px;
            height: 40px;
            flex: none;
            display: grid;
            place-content: center;
            border-radius: 12px;

            &:hover {
                background-color: var(--state-hover, var(--bg-color-2));
            }

            &--muted,
            &--muted:hover {
                background-color: color-mix(in srgb, var(--danger-color) 12%, transparent);
            }

            &--hangup,
            &--hangup:hover {
                background-color: var(--danger-color);
            }
        }
    }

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

        &__caller {
            display: flex;
            align-items: center;
            gap: 12px;
            min-width: 0;
        }

        &__list {
            display: flex;
            flex-direction: column;
            list-style: none;
            max-height: 40dvh;
            overflow-y: auto;
        }

        &__row {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 8px 2px;
            min-width: 0;

            & + & {
                border-top: 1px solid var(--border-color-2);
            }
        }

        &__who {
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

            &--lg {
                font-size: 15px;
            }
        }

        &__sub {
            font-size: 12.5px;
            color: var(--text-color-3);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        &__foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 12.5px;
            font-variant-numeric: tabular-nums;
            color: var(--text-color-3);
        }

        &__small {
            flex: none;
            height: 30px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0 10px;
            border-radius: var(--radius-control, 8px);
            font-size: 12.5px;
            font-weight: bold;
            white-space: nowrap;
            color: var(--text-color-1);
            background-color: var(--bg-color-2);

            &:disabled {
                opacity: .4;
            }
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

        &--center {
            width: 360px;
            max-width: 100%;
            gap: 28px;
            padding: 36px 24px 24px;
            border-radius: var(--radius-overlay, 24px);
            box-shadow: 0 0 0 1px var(--border-color-1), 0 24px 64px rgba(0, 0, 0, .28);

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
    }
</style>
