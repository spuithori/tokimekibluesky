<script lang="ts">
  import {_} from 'tokimeki-i18n';
  import {toast} from 'svelte-sonner';
  import {page} from '$app/state';
  import {agent, currentTimeline, settings} from '$lib/stores';
  import {smoothScrollToTopGuarded} from '$lib/components/virtual/scroll-helpers';
  import Search from '@lucide/svelte/icons/search';
  import GanttChartSquare from '@lucide/svelte/icons/gantt-chart-square';
  import MessageCircleMore from '@lucide/svelte/icons/message-circle-more';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Bell from '@lucide/svelte/icons/bell';
  import CircleX from '@lucide/svelte/icons/circle-x';
  import RefreshCcw from '@lucide/svelte/icons/refresh-ccw';
  import UserRound from '@lucide/svelte/icons/user-round';
  import CircleArrowUp from '@lucide/svelte/icons/circle-arrow-up';
  import Square from '@lucide/svelte/icons/square';
  import TrendingUp from '@lucide/svelte/icons/trending-up';
  import Clapperboard from '@lucide/svelte/icons/clapperboard';
  import Layers from '@lucide/svelte/icons/layers';
  import Database from '@lucide/svelte/icons/database';
  import Phone from '@lucide/svelte/icons/phone';
  import SideMyFeeds from "$lib/components/side/SideMyFeeds.svelte";
  import { overlayFly } from '$lib/theme/motion';
  import SideMenu from "$lib/components/side/SideMenu.svelte";
  import { clickOutside } from '$lib/clickOutSide';
  import { publishState } from "$lib/classes/publishState.svelte";
  import {type SideItem, sideState} from "$lib/classes/sideState.svelte";
  import { goto } from "$app/navigation";
  import {getColumnState} from "$lib/classes/columnState.svelte";
  import type {Column} from "$lib/types/column";
  import {makeColumn} from "$lib/components/column/catalog/columnCatalog";
  import {revealColumn} from "$lib/revealColumn";
  import SideNotification from "$lib/components/side/SideNotification.svelte";
  import SideColumns from "$lib/components/side/SideColumns.svelte";
  import SideTopic from "$lib/components/side/SideTopic.svelte";
  import {chatState} from "$lib/classes/chatState.svelte";
  import {refreshAllColumns} from "$lib/components/column/columnRefreshRegistry";
  import SideWorkspace from "$lib/components/side/SideWorkspace.svelte";
  import SideCall from "$lib/components/side/SideCall.svelte";
  import { isMobileViewport } from "$lib/viewportQuery.svelte";

  let { footer = false } = $props();
  let isWorkspaceModalOpen = $state(false);
  let isFeedsModalOpen = $state(false);
  let isNotificationModalOpen = $state(false);
  let isColumnsModalOpen = $state(false);
  let isTopicModalOpen = $state(false);
  let isMenuOpen = $state(false);
  const columnState = getColumnState();
  const junkColumnState = getColumnState(true);

  async function handleMenuAction(item: SideItem) {
      isMenuOpen = false;

      switch (item) {
          case 'workspace':
            isWorkspaceModalOpen = !isWorkspaceModalOpen;
            break;
          case 'feeds':
            isFeedsModalOpen = !isFeedsModalOpen;
            break;
          case 'chat':
            goto('/chat');
            break;
          case 'notifications':
            isNotificationModalOpen = !isNotificationModalOpen
            break;
          case 'search':
            goto('/search');
            break;
          case 'profile':
            goto(`/profile/${$agent.handle()}`);
            break;
          case 'refresher':
            handleRefresh();
            break;
          case 'scroll-top':
            try {
                if ($settings.design?.layout === 'decks') {
                    columnState.columns.forEach(column => {
                        if (column?.scrollElement) {
                            smoothScrollToTopGuarded(column.scrollElement);
                        }
                    })
                } else {
                    smoothScrollToTopGuarded(document.querySelector(':root') as HTMLElement);
                }
            } catch (e) {
                // nothing.
            }
            break;
          case 'columns':
            isColumnsModalOpen = !isColumnsModalOpen
            break;
          case 'topic':
            isTopicModalOpen = !isTopicModalOpen
            break;
          case 'tokmek':
            await goto('/');
            await goto('/profile/did:plc:z72i7hdynmk6r22z27h6tvur/feed/thevids');
            sideState.isTokStart = true;
            break;
          case 'viewer':
              goto('/atproto-viewer/' + $agent.did());
              break;
          case 'call':
              sideState.callOpen = !sideState.callOpen;
              break;
      }
  }

  async function openKakizomeColumn() {
      isMenuOpen = false;

      const query = '#TOKIMEKI書き初め';
      let column = columnState.columns.find(({algorithm, style}) => algorithm.type === 'search' && algorithm.algorithm === query && style === 'media');

      if (!column) {
          const base = makeColumn($agent.did() as string, $agent.handle() ?? '', {
              type: 'search',
              algorithm: query,
              name: $_('kakizome_everyone'),
              sort: 'latest',
              searchFilters: {hasMedia: true},
          });
          column = {...base, style: 'media', settings: {...base.settings, mediaColumns: 1}};
          columnState.add(column);
          toast.success($_('column_added'));
      }

      if (page.url.pathname !== '/') {
          junkColumnState.removeAll();
          await goto('/', {noScroll: true});
      }
      revealColumn(columnState, column.id);
  }

  function handleRefresh() {
      refreshAllColumns();
  }

  function handleViewColumn(column: Column, index: number) {
    if ($settings.design.layout === 'decks') {
      if (column.scrollElement) {
        column.scrollElement.scrollIntoView({inline: 'end', behavior: 'instant'});
      }
    } else {
      const slotIndex = columnState.slotIndexOf(column.id);
      if (slotIndex === -1 || $currentTimeline === slotIndex) {
        return false;
      }

      currentTimeline.set(slotIndex);
    }

    isColumnsModalOpen = false;
  }
</script>

<ul class="side-nav" class:side-nav--vertical={publishState.isBottom} class:side-nav--footer={footer}>
  {#each sideState.items as item}
    <li class="side-nav__item">
      <button class="side-nav__button side-nav__button--{item}" onclick={() => {handleMenuAction(item)}}>
        {#if (item === 'workspace')}
          <Layers color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Layers>
        {:else if (item === 'feeds')}
          <GanttChartSquare color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></GanttChartSquare>
        {:else if (item === 'chat')}
          <MessageCircleMore color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></MessageCircleMore>
          {#if chatState.totalChatCount + chatState.totalChatRequestCount}
            <span class="side-nav__count">{chatState.totalChatCount + chatState.totalChatRequestCount}</span>
          {/if}
        {:else if (item === 'notifications')}
          <Bell color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Bell>
        {:else if (item === 'search')}
          <Search color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Search>
        {:else if (item === 'topic')}
          <TrendingUp color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></TrendingUp>
        {:else if (item === 'profile')}
          <UserRound color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></UserRound>
        {:else if (item === 'refresher')}
          <RefreshCcw color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></RefreshCcw>
        {:else if (item === 'scroll-top')}
          <CircleArrowUp color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></CircleArrowUp>
        {:else if (item === 'columns')}
          <Square color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Square>
        {:else if (item === 'tokmek')}
          <Clapperboard color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Clapperboard>
        {:else if (item === 'viewer')}
          <Database color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Database>
        {:else if (item === 'call')}
          <Phone color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Phone>
        {/if}
      </button>
    </li>
  {/each}

  <li class="side-nav__item side-nav__item--right">
    <button class="side-nav__button" aria-label="Search" onclick={() => {isMenuOpen = !isMenuOpen}}>
      <Ellipsis color="var(--nav-secondary-icon-color)" strokeWidth="var(--icon-stroke-width, 2px)"></Ellipsis>
    </button>

    {#if (isMenuOpen)}
      <SideMenu {footer} onclose={() => isMenuOpen = false} onaction={handleMenuAction} onkakizome={openKakizomeColumn}></SideMenu>
    {/if}
  </li>
</ul>

{#if isWorkspaceModalOpen}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--workspace'}} onoutclick={() => {isWorkspaceModalOpen = false}}>
    <div class="side-modal__content">
      <SideWorkspace onclose={() => {isWorkspaceModalOpen = false}}></SideWorkspace>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {isWorkspaceModalOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

{#if isFeedsModalOpen}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--feeds'}} onoutclick={() => {isFeedsModalOpen = false}}>
    <div class="side-modal__content">
      <SideMyFeeds onclose={() => {isFeedsModalOpen = false}}></SideMyFeeds>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {isFeedsModalOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

{#if isNotificationModalOpen}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--notifications'}} onoutclick={() => {isNotificationModalOpen = false}}>
    <div class="side-modal__content">
      <SideNotification></SideNotification>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {isNotificationModalOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

{#if isColumnsModalOpen}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--columns'}} onoutclick={() => {isColumnsModalOpen = false}}>
    <div class="side-modal__content">
      <SideColumns onviewcolumn={handleViewColumn}></SideColumns>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {isColumnsModalOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

{#if isTopicModalOpen}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--topic'}} onoutclick={() => {isTopicModalOpen = false}}>
    <div class="side-modal__content">
      <SideTopic></SideTopic>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {isTopicModalOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

{#if sideState.callOpen && footer === isMobileViewport.current}
  <div class="side-modal" data-glass-overlay transition:overlayFly="{{ y: 16, duration: 250 }}" use:clickOutside={{ignoreElement: '.side-nav__button--call'}} onoutclick={() => {sideState.callOpen = false}}>
    <div class="side-modal__content">
      <SideCall></SideCall>
    </div>

    <button class="side-modal__close only-mobile" onclick={() => {sideState.callOpen = false}}>
      <CircleX size="36" color="var(--text-color-1)"></CircleX>
    </button>
  </div>
{/if}

<style lang="postcss">
  .side-nav {
      list-style: none;
      display: flex;

      @media (max-width: 767px) {
          display: none;
      }

      &__item {
          &--right {
              margin-left: auto;
              position: relative;

              @media (max-width: 767px) {
                  margin-left: 0;
                  position: sticky;
                  right: 0;
                  background-color: var(--bar-bottom-item-bg, var(--bg-color-1));

                  &::before {
                      content: '';
                      display: block;
                      position: absolute;
                      right: 100%;
                      top: 0;
                      bottom: 0;
                      width: 8px;
                      background-image: linear-gradient(to right, transparent, var(--bar-bottom-item-bg, var(--bg-color-1)));
                  }

                  &::after {
                      content: '';
                      display: block;
                      position: absolute;
                      left: 100%;
                      width: 6px;
                      background-color: var(--bar-bottom-item-bg, var(--bg-color-1));
                      top: 0;
                      bottom: 0;
                  }
              }
          }
      }

      &__button {
          display: grid;
          place-content: center;
          width: 48px;
          height: 48px;
          border-radius: var(--radius-control, 5px);

          @media (min-width: 768px) {
              height: var(--side-nav-height, 48px);
          }
          position: relative;
          transition: background-color var(--motion-duration-hover, .2s) var(--motion-easing-hover, linear);

          &:hover {
              &::after {
                  opacity: 1;
              }
          }

          &::before {
              content: '';
              display: block;
              position: absolute;
              left: 0;
              right: 0;
              top: 0;
              width: var(--nav-current-bar-width);
              height: var(--nav-current-bar-height);
              border-radius: var(--nav-current-bar-border-radius);
              background: var(--nav-current-bar-color);
              margin: auto;
              transform: scaleX(0);
              transition: transform .25s cubic-bezier(0, 0, 0.18, 1);
              box-shadow: var(--accent-glow, none);
          }

        &::after {
            content: '';
            display: block;
            position: absolute;
            left: 6px;
            right: 6px;
            bottom: 6px;
            top: 6px;
            border-radius: var(--radius-control, var(--border-radius-2));
            background-color: var(--side-nav-hover-bg-color);
            z-index: -1;
            opacity: 0;
            transition: opacity .25s cubic-bezier(0, 0, 0.18, 1);
        }

          &--current {
              &::before {
                  transform: scaleX(1);
              }
          }
      }

      &__count {
          position: absolute;
          width: 16px;
          height: 16px;
          font-size: 11px;
          font-weight: bold;
          border-radius: var(--radius-round, 50%);
          background-color: var(--danger-color);
          color: var(--on-danger, var(--bg-color-1));
          display: grid;
          place-content: center;
          right: -2px;
          top: -2px;

          @media (max-width: 767px) {
              top: 4px;
              right: 2px;
              width: 14px;
              height: 14px;
              font-size: 10px;
          }
      }

      &--vertical {
          flex-direction: column;
          gap: 8px;

          @media (max-width: 767px) {
              justify-content: flex-start;
              padding: 0;
          }

          .side-nav__button {
              &::before {
                  content: none;
              }

              &--publish {
                  display: none;
              }
          }
      }

      &--footer {
          flex-direction: row;

          @media (max-width: 767px) {
              flex: 1;
              display: flex;
              justify-content: space-around;
              padding: 0 6px;
              overflow-y: hidden;

              &::-webkit-scrollbar {
                  display: none;
              }
          }
      }
  }

  .side-modal {
      position: absolute;
      top: calc(var(--side-padding-top, 8px) + var(--side-nav-height, 48px) + 12px);
      left: calc(var(--side-rail-width, 64px) + 16px);
      height: calc(100dvh - var(--side-padding-top, 8px) - var(--side-nav-height, 48px) - 32px);
      z-index: 9999;
      width: min(var(--side-width, 340px) - 32px, 308px);
      border-radius: var(--radius-overlay, var(--border-radius-3));

      &::before {
          content: '';
          position: absolute;
          inset: 0;
          z-index: -1;
          border-radius: inherit;
          backdrop-filter: var(--side-popup-backdrop-filter, none);
          pointer-events: none;
      }

      @media (max-width: 767px) {
          top: auto;
          bottom: calc(var(--bar-bottom-height, 56px) + max(20px, var(--side-modal-floor, 0px)));
          left: 16px;
          width: calc(100% - 32px);
          height: calc(100dvh - var(--side-padding-top, 8px) - var(--side-nav-height, 48px) - 12px - max(20px, var(--side-modal-floor, 0px)));
      }

      &__content {
          position: absolute;
          inset: 0;
          box-shadow: var(--elevation-2, 0 0 12px var(--box-shadow-color-1));
          border-radius: var(--radius-overlay, var(--border-radius-3));
          overscroll-behavior-y: contain;
          background: var(--side-popup-bg, var(--surface-raised, var(--bg-color-1)));
          overflow-x: hidden;

          @media (min-width: 768px) {
              scrollbar-color: var(--scroll-bar-color) var(--scroll-bar-bg-color);
              scrollbar-width: var(--scroll-bar-width, auto);

              &::-webkit-scrollbar {
                  width: 6px;
              }

              &::-webkit-scrollbar-thumb {
                  background: var(--scroll-bar-color);
                  border-radius: 0;
              }

              &::-webkit-scrollbar-track {
                  background: var(--scroll-bar-bg-color);
                  border-radius: 0;
              }
          }
      }

      &__close {
          position: absolute;
          bottom: 12px;
          width: 36px;
          height: 36px;
          left: 0;
          right: 0;
          margin: auto;
          z-index: 1;
      }
  }
</style>