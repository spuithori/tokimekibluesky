<script lang="ts">
    import type { PresenceState } from '@bluelines-stream/sdk';
    import { calls } from './runtime.svelte';

    interface Props {
        did: string;
        size: number;
        halo?: 'speaking' | 'ringing' | null;
        mark?: PresenceState | null;
    }

    let { did, size, halo = null, mark = null }: Props = $props();

    const avatar = $derived(calls.profiles.get(did)?.avatar);
</script>

<span
    class="call-avatar"
    class:call-avatar--speaking={halo === 'speaking'}
    class:call-avatar--ringing={halo === 'ringing'}
    style:width="{size}px"
    style:height="{size}px"
    style:--call-wave={halo === 'ringing' ? 1 + size / 4 / (size + 8) : null}
>
    {#if avatar}
        <img src={avatar} alt="" width={size} height={size} loading="lazy" />
    {/if}

    {#if mark && mark !== 'offline'}
        <span class="call-avatar__mark call-avatar__mark--{mark}"></span>
    {/if}
</span>

<style lang="postcss">
    .call-avatar {
        position: relative;
        display: block;
        flex: none;
        border-radius: 50%;
        background-color: var(--bg-color-2);

        img {
            display: block;
            width: 100%;
            height: 100%;
            border-radius: 50%;
            object-fit: cover;
        }

        &--speaking {
            box-shadow: 0 0 0 2px var(--bg-color-1), 0 0 0 4px var(--primary-color);
        }

        &--ringing {
            box-shadow: 0 0 0 2px var(--bg-color-1), 0 0 0 4px color-mix(in srgb, var(--primary-color) 45%, transparent);

            &::before,
            &::after {
                content: '';
                position: absolute;
                inset: -4px;
                border: 2px solid var(--primary-color);
                border-radius: 50%;
                opacity: 0;
                pointer-events: none;
                animation: call-avatar-wave 2s cubic-bezier(.2, .6, .4, 1) infinite;
            }

            &::after {
                animation-delay: 1s;
            }

            @media (prefers-reduced-motion: reduce) {
                box-shadow: 0 0 0 2px var(--bg-color-1), 0 0 0 4px color-mix(in srgb, var(--primary-color) 45%, transparent), 0 0 0 8px color-mix(in srgb, var(--primary-color) 16%, transparent);

                &::before,
                &::after {
                    content: none;
                }
            }
        }

        &__mark {
            position: absolute;
            right: -1px;
            bottom: -1px;
            width: 14px;
            height: 14px;
            display: grid;
            place-content: center;
            border-radius: 50%;
            background-color: var(--primary-color);
            box-shadow: 0 0 0 2.5px var(--bg-color-1);

            &--available {
                background-color: var(--bg-color-1);
                box-shadow: 0 0 0 2.5px var(--bg-color-1), inset 0 0 0 3px var(--primary-color);
            }

            &--busy {
                background-color: var(--text-color-3);

                &::after {
                    content: '';
                    width: 7px;
                    height: 2px;
                    border-radius: 1px;
                    background-color: var(--bg-color-1);
                }
            }
        }
    }

    @keyframes call-avatar-wave {
        from {
            transform: scale(1);
            opacity: .55;
        }

        to {
            transform: scale(var(--call-wave));
            opacity: 0;
        }
    }
</style>
